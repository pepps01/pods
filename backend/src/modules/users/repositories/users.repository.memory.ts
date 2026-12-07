import { uuidv7 } from 'uuidv7';
import type { NewUser, ProfilePatch, User, UserAccessPatch, UserCounts, UserListFilter } from '../models/user.model';
import { DuplicateUserError, type Page, type UsersRepository } from './users.repository';

/** In-memory fake for service tests. */
export class InMemoryUsersRepository implements UsersRepository {
  readonly rows = new Map<string, { user: User; passwordHash: string }>();

  async findById(id: string) {
    return this.rows.get(id)?.user ?? null;
  }

  async findCredentialsByEmail(email: string) {
    return [...this.rows.values()].find((r) => r.user.email === email.toLowerCase()) ?? null;
  }

  async create(input: NewUser): Promise<User> {
    const all = [...this.rows.values()].map((r) => r.user);
    if (all.some((u) => u.email === input.email.toLowerCase())) throw new DuplicateUserError('email');
    if (all.some((u) => u.profile.username === input.username.toLowerCase())) {
      throw new DuplicateUserError('username');
    }
    const user: User = {
      id: uuidv7(),
      email: input.email.toLowerCase(),
      role: input.role ?? 'reader',
      status: 'active',
      emailVerifiedAt: null,
      createdAt: new Date(),
      profile: { username: input.username.toLowerCase(), displayName: input.displayName, bio: null, avatarMediaId: null, interests: [] },
    };
    this.rows.set(user.id, { user, passwordHash: input.passwordHash });
    return user;
  }

  async updateAccess(id: string, patch: UserAccessPatch): Promise<User> {
    const row = this.rows.get(id);
    if (!row) throw new Error('not found');
    row.user = { ...row.user, ...patch };
    return row.user;
  }

  async updateProfile(id: string, patch: ProfilePatch): Promise<User> {
    const row = this.rows.get(id);
    if (!row) throw new Error('not found');
    const username = patch.username?.toLowerCase();
    if (username && [...this.rows.values()].some((r) => r.user.id !== id && r.user.profile.username === username)) {
      throw new DuplicateUserError('username');
    }
    row.user = { ...row.user, profile: { ...row.user.profile, ...patch, ...(username ? { username } : {}) } };
    return row.user;
  }

  async passwordHash(id: string) {
    return this.rows.get(id)?.passwordHash ?? null;
  }

  async setPassword(id: string, passwordHash: string) {
    this.rows.get(id)!.passwordHash = passwordHash;
  }

  async markEmailVerified(id: string, email: string, at: Date) {
    const row = this.rows.get(id);
    if (!row || row.user.email !== email) return false;
    row.user = { ...row.user, emailVerifiedAt: at };
    return true;
  }

  async anonymize(id: string) {
    this.rows.delete(id);
  }

  async list(f: UserListFilter): Promise<Page<User>> {
    const items = [...this.rows.values()]
      .map((r) => r.user)
      .filter((u) => (!f.role || u.role === f.role) && (!f.status || u.status === f.status))
      .sort((a, b) => b.id.localeCompare(a.id))
      .filter((u) => !f.cursor || u.id < f.cursor);
    const page = items.slice(0, f.limit);
    return { items: page, nextCursor: items.length > f.limit ? page[page.length - 1]!.id : null };
  }

  async counts(): Promise<UserCounts> {
    const all = [...this.rows.values()].map((r) => r.user);
    const by = (p: (u: User) => boolean) => all.filter(p).length;
    return {
      total: all.length,
      readers: by((u) => u.role === 'reader'),
      creators: by((u) => u.role === 'creator'),
      admins: by((u) => u.role === 'admin'),
      suspended: by((u) => u.status === 'suspended'),
      newLast7Days: all.length,
    };
  }
}
