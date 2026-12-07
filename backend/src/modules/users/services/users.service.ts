import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../../platform/db/tx';
import { ConflictError, NotFoundError } from '../../../platform/http/app-error';
import type { NewUser, ProfilePatch, User, UserAccessPatch, UserCounts, UserListFilter } from '../models/user.model';
import {
  DuplicateUserError,
  type Page,
  USERS_REPOSITORY,
  type UsersRepository,
} from '../repositories/users.repository';

/** Public service of the users module. Other modules (auth, admin) go through this. */
@Injectable()
export class UsersService {
  constructor(@Inject(USERS_REPOSITORY) private readonly users: UsersRepository) {}

  async getById(id: string, tx?: Tx): Promise<User> {
    const user = await this.users.findById(id, tx);
    if (!user) throw new NotFoundError('user');
    return user;
  }

  findCredentials(email: string) {
    return this.users.findCredentialsByEmail(email);
  }

  async register(input: NewUser, tx?: Tx): Promise<User> {
    try {
      return await this.users.create(input, tx);
    } catch (e) {
      if (e instanceof DuplicateUserError) {
        throw new ConflictError(
          `${e.field}_taken`,
          e.field === 'email' ? 'An account with this email already exists' : 'That username is taken',
        );
      }
      throw e;
    }
  }

  updateAccess(id: string, patch: UserAccessPatch, tx?: Tx): Promise<User> {
    return this.users.updateAccess(id, patch, tx);
  }

  async updateProfile(id: string, patch: ProfilePatch, tx?: Tx): Promise<User> {
    try {
      return await this.users.updateProfile(id, patch, tx);
    } catch (e) {
      if (e instanceof DuplicateUserError) throw new ConflictError('username_taken', 'That username is taken');
      throw e;
    }
  }

  passwordHash(id: string, tx?: Tx) {
    return this.users.passwordHash(id, tx);
  }

  setPassword(id: string, passwordHash: string, tx?: Tx) {
    return this.users.setPassword(id, passwordHash, tx);
  }

  markEmailVerified(id: string, email: string, at: Date, tx?: Tx) {
    return this.users.markEmailVerified(id, email, at, tx);
  }

  anonymize(id: string, at: Date, tx?: Tx) {
    return this.users.anonymize(id, at, tx);
  }

  list(filter: UserListFilter): Promise<Page<User>> {
    return this.users.list(filter);
  }

  counts(): Promise<UserCounts> {
    return this.users.counts();
  }
}
