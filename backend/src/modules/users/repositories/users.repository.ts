import type { Tx } from '../../../platform/db/tx';
import type { NewUser, User, UserAccessPatch, UserCounts, UserListFilter } from '../models/user.model';

export const USERS_REPOSITORY = Symbol('UsersRepository');

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export class DuplicateUserError extends Error {
  constructor(readonly field: 'email' | 'username') {
    super(`duplicate ${field}`);
  }
}

export interface UsersRepository {
  findById(id: string, tx?: Tx): Promise<User | null>;
  /** For sign-in only: the single place a password hash leaves the repository. */
  findCredentialsByEmail(email: string, tx?: Tx): Promise<{ user: User; passwordHash: string } | null>;
  /** Throws DuplicateUserError when the email or username is taken. */
  create(input: NewUser, tx?: Tx): Promise<User>;
  updateAccess(id: string, patch: UserAccessPatch, tx?: Tx): Promise<User>;
  list(filter: UserListFilter, tx?: Tx): Promise<Page<User>>;
  counts(tx?: Tx): Promise<UserCounts>;
}
