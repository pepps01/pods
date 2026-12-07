/**
 * Port for payment providers (BUILD_PLAN §1 "Payments"). Fulfilment never trusts the
 * client: only a verified webhook or a server-side fetch can mark a payment paid.
 */
export const PAYMENT_PROVIDER = Symbol('PaymentProvider');

export interface CheckoutInit {
  reference: string;
  amountMinor: bigint;
  currency: string;
  email: string;
  /** Where the provider sends the payer afterwards. */
  callbackUrl: string;
  metadata: Record<string, string>;
}

/** A charge as the provider reports it, normalised. */
export interface ProviderCharge {
  /** Unique per provider event, used to ignore replays. */
  eventId: string;
  status: 'success' | 'failed' | 'pending';
  reference: string;
  amountMinor: bigint;
  currency: string;
  /** What the provider kept; null if it did not say. */
  feeMinor: bigint | null;
  raw: unknown;
}

/** A payout (transfer to a bank account) as the provider reports it, normalised. */
export interface ProviderTransfer {
  eventId: string;
  /** Our withdrawal reference. */
  reference: string;
  status: 'success' | 'failed' | 'pending';
  /** The provider's id for the transfer. */
  transferCode: string | null;
  feeMinor: bigint | null;
  failureReason: string | null;
  raw: unknown;
}

export interface TransferInit {
  reference: string;
  amountMinor: bigint;
  currency: string;
  recipientCode: string;
  reason: string;
}

export type WebhookResult =
  // Both null = an event type we do not handle.
  | { ok: true; charge: ProviderCharge | null; transfer?: ProviderTransfer | null }
  | { ok: false }; // bad signature or body

export interface PaymentProvider {
  readonly name: string;
  initCheckout(input: CheckoutInit): Promise<{ authorizationUrl: string }>;
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookResult;
  /** Server-side check of one charge (the "verify" call); null if the provider has no record. */
  fetchCharge(reference: string): Promise<ProviderCharge | null>;

  // ── Payouts ──
  listBanks(): Promise<{ code: string; name: string }[]>;
  /** Name verification: the account holder's name, or null if the account does not exist. */
  resolveAccount(accountNumber: string, bankCode: string): Promise<{ accountName: string } | null>;
  createRecipient(input: { accountName: string; accountNumber: string; bankCode: string; currency: string }): Promise<{ recipientCode: string }>;
  /** Sends money. Safe to repeat: the provider refuses a second transfer with the same reference. */
  initTransfer(input: TransferInit): Promise<ProviderTransfer>;
  fetchTransfer(reference: string): Promise<ProviderTransfer | null>;
  /** Gives a charge back to the payer, in full. The provider may finish it later. */
  refund(reference: string, amountMinor: bigint): Promise<{ status: 'pending' | 'processed' }>;
}

export class PaymentProviderError extends Error {}

/**
 * Paystack's local NGN card fee: 1.5% + ₦100, the ₦100 waived under ₦2,500, capped at
 * ₦2,000. Used only to estimate when a provider does not report its fee (the fake).
 */
export function estimatePaystackFee(amountMinor: bigint): bigint {
  const pct = (amountMinor * 15n + 999n) / 1000n;
  const flat = amountMinor >= 250_000n ? 10_000n : 0n;
  const fee = pct + flat;
  return fee > 200_000n ? 200_000n : fee;
}

/**
 * Paystack's NGN transfer fee: ₦10 up to ₦5,000, ₦25 up to ₦50,000, ₦50 above. The platform
 * pays it. Used when the provider does not report the fee.
 */
export function estimateTransferFee(amountMinor: bigint): bigint {
  if (amountMinor <= 500_000n) return 1_000n;
  if (amountMinor <= 5_000_000n) return 2_500n;
  return 5_000n;
}
