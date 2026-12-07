import type { AdminPaymentRow, PaymentKind, PaymentStatus, StatementLine, StoryEarningsRow } from '../models/payment.model';

export type { AdminPaymentRow, StatementLine, StoryEarningsRow } from '../models/payment.model';

export const EARNINGS_REPOSITORY = Symbol('EarningsRepository');

type Keyset = { at: Date; id: string } | undefined;

/** Read-only queries for the earnings dashboard and the admin payments view. */
export interface EarningsRepository {
  /** Everything the creator has earned from sales and tips (their share). */
  lifetime(walletId: string): Promise<bigint>;
  /** The earliest uncleared pending credit, with everything clearing within a day of it. */
  nextRelease(walletId: string): Promise<{ amountMinor: bigint; at: Date } | null>;
  storyEarnings(walletId: string, limit: number): Promise<StoryEarningsRow[]>;
  statement(walletId: string, after: Keyset, limit: number): Promise<StatementLine[]>;

  adminPayments(f: { status?: PaymentStatus; kind?: PaymentKind; reference?: string }, after: Keyset, limit: number): Promise<AdminPaymentRow[]>;
  /** Paid sales and tips since `since`: gross, platform share and count. */
  revenueSince(since: Date): Promise<{ grossMinor: bigint; platformMinor: bigint; count: number }>;
  /** Owed to creators: their pending and available balances plus withdrawals on the way. */
  creatorLiability(): Promise<bigint>;
}
