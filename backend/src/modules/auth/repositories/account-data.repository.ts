import type { Tx } from '../../../platform/db/tx';
import type { AccountExport } from '../models/account.model';

export const ACCOUNT_DATA_REPOSITORY = Symbol('AccountDataRepository');

/** Reads and removes one person's data across modules (data export and account deletion). */
export interface AccountDataRepository {
  exportFor(userId: string, tx?: Tx): Promise<AccountExport>;
  /**
   * Removes what deletion must remove: stories (soft-deleted), follows, likes, bookmarks,
   * reading history, notifications, push tokens and the payout account. Comments are kept
   * but show as "Deleted account" through the anonymised profile. Money records stay
   * (legal retention) but point at the anonymised user.
   */
  purge(userId: string, at: Date, tx?: Tx): Promise<void>;
}
