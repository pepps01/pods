import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  estimatePaystackFee,
  type CheckoutInit,
  type PaymentProvider,
  type ProviderCharge,
  type ProviderTransfer,
  type TransferInit,
  type WebhookResult,
} from './payment-provider.port';

const SECRET = 'pods-fake-provider';
export const FAKE_SIGNATURE_HEADER = 'x-fake-signature';

const BANKS = [
  { code: '044', name: 'Access Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '058', name: 'Guaranty Trust Bank' },
  { code: '999992', name: 'OPay' },
  { code: '033', name: 'United Bank for Africa' },
  { code: '057', name: 'Zenith Bank' },
];

/**
 * Test accounts: 0000000000 does not exist; numbers ending in 0001 exist but every transfer
 * to them fails. Any other 10-digit number works.
 */
export const FAKE_MISSING_ACCOUNT = '0000000000';
export const FAKE_FAILING_SUFFIX = '0001';

type FakeEvent = { event: 'charge.success' | 'charge.failed'; reference: string; amount: string; currency: string; fee: string };

/**
 * Development stand-in for a real provider. Checkout opens a page on the web app
 * (/dev/checkout/<ref>); its buttons produce a signed webhook body that goes through the
 * same verification and fulfilment path as a real one.
 */
export class FakeProvider implements PaymentProvider {
  readonly name = 'fake';
  private readonly charges = new Map<string, ProviderCharge>();
  private readonly transfers = new Map<string, ProviderTransfer>();

  constructor(private readonly webOrigin: string) {}

  async initCheckout(input: CheckoutInit) {
    const callback = encodeURIComponent(input.callbackUrl);
    return { authorizationUrl: `${this.webOrigin}/dev/checkout/${encodeURIComponent(input.reference)}?callback=${callback}` };
  }

  /** What the fake checkout page "sends" when the payer chooses an outcome. */
  signedWebhook(outcome: 'success' | 'failed', p: { reference: string; amountMinor: bigint; currency: string }) {
    const body: FakeEvent = {
      event: outcome === 'success' ? 'charge.success' : 'charge.failed',
      reference: p.reference,
      amount: p.amountMinor.toString(),
      currency: p.currency,
      fee: outcome === 'success' ? estimatePaystackFee(p.amountMinor).toString() : '0',
    };
    const raw = Buffer.from(JSON.stringify(body));
    return { raw, headers: { [FAKE_SIGNATURE_HEADER]: createHmac('sha256', SECRET).update(raw).digest('hex') } };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookResult {
    const sig = headers[FAKE_SIGNATURE_HEADER];
    if (typeof sig !== 'string') return { ok: false };
    const expected = createHmac('sha256', SECRET).update(rawBody).digest();
    const given = Buffer.from(sig, 'hex');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false };
    let e: FakeEvent;
    try {
      e = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { ok: false };
    }
    const charge: ProviderCharge = {
      eventId: `${e.event}:${e.reference}`,
      status: e.event === 'charge.success' ? 'success' : 'failed',
      reference: e.reference,
      amountMinor: BigInt(e.amount),
      currency: e.currency,
      feeMinor: BigInt(e.fee),
      raw: e,
    };
    this.charges.set(e.reference, charge);
    return { ok: true, charge };
  }

  async fetchCharge(reference: string) {
    return this.charges.get(reference) ?? null;
  }

  async listBanks() {
    return BANKS;
  }

  async resolveAccount(accountNumber: string, bankCode: string) {
    if (accountNumber === FAKE_MISSING_ACCOUNT || !BANKS.some((b) => b.code === bankCode)) return null;
    return { accountName: `TEST ACCOUNT ${accountNumber.slice(-4)}` };
  }

  /** The recipient code carries the account number, so it survives an API restart. */
  async createRecipient(input: { accountNumber: string; bankCode: string }) {
    return { recipientCode: `RCP_fake_${input.bankCode}_${input.accountNumber}` };
  }

  /** Settles at once (a real provider usually answers "pending" and sends a webhook later). */
  async initTransfer(input: TransferInit) {
    const existing = this.transfers.get(input.reference);
    if (existing) return existing;
    const fails = input.recipientCode.endsWith(FAKE_FAILING_SUFFIX);
    const t: ProviderTransfer = {
      eventId: `transfer.${fails ? 'failed' : 'success'}:${input.reference}`,
      reference: input.reference,
      status: fails ? 'failed' : 'success',
      transferCode: `TRF_fake_${input.reference.slice(-8)}`,
      feeMinor: null,
      failureReason: fails ? 'The bank could not credit this account' : null,
      raw: { ...input, amountMinor: input.amountMinor.toString() },
    };
    this.transfers.set(input.reference, t);
    return t;
  }

  async fetchTransfer(reference: string) {
    return this.transfers.get(reference) ?? null;
  }

  readonly refunds: { reference: string; amountMinor: bigint }[] = [];

  async refund(reference: string, amountMinor: bigint) {
    this.refunds.push({ reference, amountMinor });
    return { status: 'processed' as const };
  }
}
