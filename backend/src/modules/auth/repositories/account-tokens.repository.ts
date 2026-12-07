import type { Tx } from '../../../platform/db/tx';
import type { AccountToken, AccountTokenPurpose, NewAccountToken } from '../models/account.model';

export const ACCOUNT_TOKENS_REPOSITORY = Symbol('AccountTokensRepository');

export interface AccountTokensRepository {
  create(input: NewAccountToken, tx?: Tx): Promise<void>;
  /** Marks the token used and returns it, only if it is unused and not expired (atomic). */
  consume(tokenHash: string, purpose: AccountTokenPurpose, now: Date, tx?: Tx): Promise<AccountToken | null>;
  /** Voids every open token of this purpose (a newer link replaces older ones). */
  voidAll(userId: string, purpose: AccountTokenPurpose, now: Date, tx?: Tx): Promise<void>;
}
