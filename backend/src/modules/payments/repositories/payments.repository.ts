import type { Tx } from '../../../platform/db/tx';
import type { NewPayment, Payment, PaymentStatus, ProviderEventRecord } from '../models/payment.model';

export const PAYMENTS_REPOSITORY = Symbol('PaymentsRepository');

/** Payments, provider events, purchases (entitlements) and tips. */
export interface PaymentsRepository {
  create(input: NewPayment, tx?: Tx): Promise<Payment>;
  findByReference(provider: string, reference: string, tx?: Tx): Promise<Payment | null>;
  /** Locks the row for the rest of the transaction (SELECT … FOR UPDATE). */
  lockByReference(provider: string, reference: string, tx: Tx): Promise<Payment | null>;
  markPaid(id: string, p: { providerFeeMinor: bigint | null; paidAt: Date; raw: unknown }, tx: Tx): Promise<void>;
  setStatus(id: string, status: PaymentStatus, raw: unknown, tx: Tx): Promise<void>;
  /** False if this provider event was stored before (a replay). */
  recordEvent(e: ProviderEventRecord, tx: Tx): Promise<boolean>;
  markEventProcessed(provider: string, providerEventId: string, tx: Tx): Promise<void>;

  /** True if the user owns the story (a purchase that is not refunded). */
  hasPurchase(userId: string, storyId: string, tx?: Tx): Promise<boolean>;
  /** Ignored if the user already owns it. Returns whether a new entitlement was made. */
  createPurchase(p: { userId: string; storyId: string; paymentId: string; priceMinor: bigint; currency: string }, tx: Tx): Promise<boolean>;
  createTip(
    t: { fromUserId: string; creatorId: string; storyId: string | null; paymentId: string; amountMinor: bigint; currency: string; message: string | null },
    tx: Tx,
  ): Promise<void>;
}
