import type { Tx } from '../../../platform/db/tx';
import type { NewUser, ProfilePatch, User, UserAccessPatch, UserCounts, UserListFilter } from '../models/user.model';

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
  /** Throws DuplicateUserError('username') when the new username is taken. */
  updateProfile(id: string, patch: ProfilePatch, tx?: Tx): Promise<User>;
  passwordHash(id: string, tx?: Tx): Promise<string | null>;
  setPassword(id: string, passwordHash: string, tx?: Tx): Promise<void>;
  /** Marks the email verified if it is still the account's email. Returns whether it did. */
  markEmailVerified(id: string, email: string, at: Date, tx?: Tx): Promise<boolean>;
  /**
   * Deletes the account: personal data is replaced, the row is soft-deleted (money records
   * keep pointing at it), and the email and username become free again.
   */
  anonymize(id: string, at: Date, tx?: Tx): Promise<void>;
  list(filter: UserListFilter, tx?: Tx): Promise<Page<User>>;
  counts(tx?: Tx): Promise<UserCounts>;
}
