import type { Tx } from '../../../platform/db/tx';
import type { NewWithdrawal, PayoutAccount, Person, Withdrawal, WithdrawalStatus } from '../models/payment.model';

export const PAYOUTS_REPOSITORY = Symbol('PayoutsRepository');

export type WithdrawalPatch = Partial<
  Pick<Withdrawal, 'status' | 'providerRef' | 'failureReason' | 'attempts' | 'nextAttemptAt' | 'paidAt'>
>;

export type { Person } from '../models/payment.model';

/** Payout accounts and withdrawals. */
export interface PayoutsRepository {
  findAccount(creatorId: string): Promise<PayoutAccount | null>;
  /** One account per creator: saving replaces the previous one. */
  saveAccount(a: Omit<PayoutAccount, 'id'>): Promise<PayoutAccount>;

  createWithdrawal(w: NewWithdrawal, tx: Tx): Promise<Withdrawal>;
  findWithdrawal(id: string): Promise<Withdrawal | null>;
  /** SELECT … FOR UPDATE by our transfer reference. */
  lockByReference(provider: string, reference: string, tx: Tx): Promise<Withdrawal | null>;
  update(id: string, patch: WithdrawalPatch, tx?: Tx): Promise<void>;
  /**
   * Atomically moves due `requested` withdrawals (all, or just `id`) to `processing` and
   * counts the attempt. Two workers never claim the same one.
   */
  claim(now: Date, limit: number, id?: string): Promise<Withdrawal[]>;
  /** `processing` for longer than `before`: the provider is asked what happened. */
  staleProcessing(before: Date, limit: number): Promise<Withdrawal[]>;
  /** Requested or processing withdrawals of this creator. */
  inFlight(creatorId: string, tx?: Tx): Promise<Withdrawal[]>;
  sumPaid(creatorId: string): Promise<bigint>;

  listByCreator(creatorId: string, after: { at: Date; id: string } | undefined, limit: number): Promise<Withdrawal[]>;
  listAll(status: WithdrawalStatus | undefined, after: { at: Date; id: string } | undefined, limit: number): Promise<(Withdrawal & { creator: Person })[]>;
  countByStatus(): Promise<Record<WithdrawalStatus, number>>;
}
