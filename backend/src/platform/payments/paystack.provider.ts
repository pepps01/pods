import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  PaymentProviderError,
  type CheckoutInit,
  type PaymentProvider,
  type ProviderCharge,
  type ProviderTransfer,
  type TransferInit,
  type WebhookResult,
} from './payment-provider.port';

type PaystackTx = {
  id: number;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  fees?: number | null;
};

const toCharge = (event: string, d: PaystackTx): ProviderCharge => ({
  // Paystack events carry no id of their own; the transaction id plus event name is unique.
  eventId: `${event}:${d.id}`,
  status: d.status === 'success' ? 'success' : d.status === 'failed' || d.status === 'abandoned' || d.status === 'reversed' ? 'failed' : 'pending',
  reference: d.reference,
  amountMinor: BigInt(d.amount),
  currency: d.currency,
  feeMinor: d.fees == null ? null : BigInt(d.fees),
  raw: d,
});

type PaystackTransfer = {
  id?: number;
  reference: string;
  transfer_code?: string | null;
  status: string;
  reason?: string | null;
  fee_charged?: number | null;
};

const TRANSFER_EVENTS = new Set(['transfer.success', 'transfer.failed', 'transfer.reversed']);

const toTransfer = (event: string, d: PaystackTransfer): ProviderTransfer => {
  // `otp` (OTP required) and `pending`/`received`/`queued` are all still in flight.
  const status = d.status === 'success' ? 'success' : d.status === 'failed' || d.status === 'reversed' || d.status === 'abandoned' ? 'failed' : 'pending';
  return {
    eventId: `${event}:${d.transfer_code ?? d.id ?? d.reference}`,
    reference: d.reference,
    status,
    transferCode: d.transfer_code ?? null,
    feeMinor: d.fee_charged == null ? null : BigInt(d.fee_charged),
    failureReason: status === 'failed' ? (d.reason && d.reason !== 'Withdrawal' ? d.reason : `The transfer was ${d.status}`) : null,
    raw: d,
  };
};

/**
 * Paystack adapter. Webhooks are signed with HMAC-SHA512 of the raw body using the secret
 * key (header `x-paystack-signature`). Re-check against Paystack's docs before going live.
 */
export class PaystackProvider implements PaymentProvider {
  readonly name = 'paystack';

  constructor(
    private readonly secretKey: string,
    private readonly baseUrl = 'https://api.paystack.co',
    private readonly http: typeof fetch = fetch,
  ) {}

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const res = await this.http(`${this.baseUrl}${path}`, {
      method,
      headers: { authorization: `Bearer ${this.secretKey}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: T } | null;
    if (!res.ok || !json?.status) throw new PaymentProviderError(`Paystack ${path} failed: ${res.status} ${json?.message ?? ''}`.trim());
    return json.data as T;
  }

  async initCheckout(input: CheckoutInit) {
    if (input.amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentProviderError('Amount too large');
    const data = await this.call<{ authorization_url: string }>('POST', '/transaction/initialize', {
      email: input.email,
      amount: Number(input.amountMinor),
      currency: input.currency,
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    });
    return { authorizationUrl: data.authorization_url };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookResult {
    const sig = headers['x-paystack-signature'];
    if (typeof sig !== 'string') return { ok: false };
    const expected = createHmac('sha512', this.secretKey).update(rawBody).digest();
    const given = Buffer.from(sig, 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false };
    let body: { event?: string; data?: PaystackTx };
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { ok: false };
    }
    if (body.event && TRANSFER_EVENTS.has(body.event) && body.data?.reference) {
      // The event name is the outcome; the body's status can lag behind it.
      const d = body.data as unknown as PaystackTransfer;
      const status = body.event === 'transfer.success' ? 'success' : 'failed';
      return { ok: true, charge: null, transfer: toTransfer(body.event, { ...d, status: body.event === 'transfer.reversed' ? 'reversed' : status }) };
    }
    if ((body.event !== 'charge.success' && body.event !== 'charge.failed') || !body.data?.reference) return { ok: true, charge: null };
    return { ok: true, charge: toCharge(body.event, body.data) };
  }

  async fetchCharge(reference: string) {
    try {
      const d = await this.call<PaystackTx>('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
      return toCharge(d.status === 'success' ? 'charge.success' : `charge.${d.status}`, d);
    } catch (e) {
      if (e instanceof PaymentProviderError && / 404 /.test(e.message)) return null;
      throw e;
    }
  }

  async listBanks() {
    const banks = await this.call<{ name: string; code: string; active?: boolean }[]>('GET', '/bank?country=nigeria&currency=NGN&perPage=100');
    return banks.filter((b) => b.active !== false).map((b) => ({ code: b.code, name: b.name }));
  }

  async resolveAccount(accountNumber: string, bankCode: string) {
    try {
      const d = await this.call<{ account_name: string }>(
        'GET',
        `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
      );
      return { accountName: d.account_name };
    } catch (e) {
      // Paystack answers 422 when the account cannot be found.
      if (e instanceof PaymentProviderError && / (400|404|422) /.test(e.message)) return null;
      throw e;
    }
  }

  async createRecipient(input: { accountName: string; accountNumber: string; bankCode: string; currency: string }) {
    const d = await this.call<{ recipient_code: string }>('POST', '/transferrecipient', {
      type: 'nuban',
      name: input.accountName,
      account_number: input.accountNumber,
      bank_code: input.bankCode,
      currency: input.currency,
    });
    return { recipientCode: d.recipient_code };
  }

  async initTransfer(input: TransferInit) {
    if (input.amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) throw new PaymentProviderError('Amount too large');
    const d = await this.call<PaystackTransfer>('POST', '/transfer', {
      source: 'balance',
      amount: Number(input.amountMinor),
      currency: input.currency,
      recipient: input.recipientCode,
      reference: input.reference,
      reason: input.reason,
    });
    return toTransfer(`transfer.${d.status}`, { ...d, reference: d.reference ?? input.reference });
  }

  async refund(reference: string, amountMinor: bigint) {
    const d = await this.call<{ status?: string }>('POST', '/refund', { transaction: reference, amount: Number(amountMinor) });
    return { status: d.status === 'processed' ? ('processed' as const) : ('pending' as const) };
  }

  async fetchTransfer(reference: string) {
    try {
      const d = await this.call<PaystackTransfer>('GET', `/transfer/verify/${encodeURIComponent(reference)}`);
      return toTransfer(`transfer.${d.status}`, d);
    } catch (e) {
      if (e instanceof PaymentProviderError && / 404 /.test(e.message)) return null;
      throw e;
    }
  }
}
