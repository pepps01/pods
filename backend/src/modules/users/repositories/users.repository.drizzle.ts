import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { userProfiles, users, type UserProfileRow, type UserRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import { escapeLike } from '../../../platform/db/like';
import { isUniqueViolation } from '../../../platform/db/pg-errors';
import type { Tx } from '../../../platform/db/tx';
import type { NewUser, ProfilePatch, User, UserAccessPatch, UserCounts, UserListFilter } from '../models/user.model';
import { DuplicateUserError, type Page, type UsersRepository } from './users.repository';

const toModel = (u: UserRow, p: UserProfileRow): User => ({
  id: u.id,
  email: u.email,
  role: u.role,
  status: u.status,
  emailVerifiedAt: u.emailVerifiedAt,
  createdAt: u.createdAt,
  profile: { username: p.username, displayName: p.displayName, bio: p.bio, avatarMediaId: p.avatarMediaId, interests: p.interests },
});

@Injectable()
export class DrizzleUsersRepository implements UsersRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private base(tx?: Tx) {
    return executor(this.db, tx)
      .select({ u: users, p: userProfiles })
      .from(users)
      .innerJoin(userProfiles, eq(userProfiles.userId, users.id));
  }

  async findById(id: string, tx?: Tx): Promise<User | null> {
    const [row] = await this.base(tx)
      .where(and(eq(users.id, id), isNull(users.deletedAt)))
      .limit(1);
    return row ? toModel(row.u, row.p) : null;
  }

  async findCredentialsByEmail(email: string, tx?: Tx) {
    const [row] = await this.base(tx)
      .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
      .limit(1);
    return row ? { user: toModel(row.u, row.p), passwordHash: row.u.passwordHash } : null;
  }

  async create(input: NewUser, tx?: Tx): Promise<User> {
    const run = async (q: Db) => {
      const [u] = await q
        .insert(users)
        .values({ email: input.email.toLowerCase(), passwordHash: input.passwordHash, role: input.role ?? 'reader' })
        .returning();
      const [p] = await q
        .insert(userProfiles)
        .values({ userId: u!.id, username: input.username.toLowerCase(), displayName: input.displayName })
        .returning();
      return toModel(u!, p!);
    };
    try {
      // Both inserts must succeed together; reuse the caller's transaction when there is one.
      return tx ? await run(executor(this.db, tx)) : await this.db.transaction((t) => run(t as unknown as Db));
    } catch (e) {
      if (isUniqueViolation(e, 'users_email_uq')) throw new DuplicateUserError('email');
      if (isUniqueViolation(e, 'user_profiles_username_uq')) throw new DuplicateUserError('username');
      throw e;
    }
  }

  async updateAccess(id: string, patch: UserAccessPatch, tx?: Tx): Promise<User> {
    await executor(this.db, tx).update(users).set(patch).where(eq(users.id, id));
    const user = await this.findById(id, tx);
    if (!user) throw new Error(`user ${id} vanished during update`);
    return user;
  }

  async updateProfile(id: string, patch: ProfilePatch, tx?: Tx): Promise<User> {
    const set = { ...patch, ...(patch.username ? { username: patch.username.toLowerCase() } : {}) };
    try {
      await executor(this.db, tx).update(userProfiles).set(set).where(eq(userProfiles.userId, id));
    } catch (e) {
      if (isUniqueViolation(e, 'user_profiles_username_uq')) throw new DuplicateUserError('username');
      throw e;
    }
    const user = await this.findById(id, tx);
    if (!user) throw new Error(`user ${id} vanished during update`);
    return user;
  }

  async passwordHash(id: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select({ h: users.passwordHash })
      .from(users)
      .where(and(eq(users.id, id), isNull(users.deletedAt)));
    return row?.h ?? null;
  }

  async setPassword(id: string, passwordHash: string, tx?: Tx) {
    await executor(this.db, tx).update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  async markEmailVerified(id: string, email: string, at: Date, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .update(users)
      .set({ emailVerifiedAt: at })
      .where(and(eq(users.id, id), eq(users.email, email), isNull(users.deletedAt)))
      .returning({ id: users.id });
    return rows.length > 0;
  }

  async anonymize(id: string, at: Date, tx?: Tx) {
    const db = executor(this.db, tx);
    const short = id.replaceAll('-', '').slice(-12);
    await db
      .update(users)
      .set({ email: `deleted+${id}@pods.invalid`, passwordHash: '!', status: 'suspended', emailVerifiedAt: null, deletedAt: at })
      .where(eq(users.id, id));
    await db
      .update(userProfiles)
      .set({ username: `deleted_${short}`, displayName: 'Deleted account', bio: null, avatarMediaId: null, interests: [] })
      .where(eq(userProfiles.userId, id));
  }

  async list(f: UserListFilter, tx?: Tx): Promise<Page<User>> {
    const conds: (SQL | undefined)[] = [isNull(users.deletedAt)];
    if (f.role) conds.push(eq(users.role, f.role));
    if (f.status) conds.push(eq(users.status, f.status));
    if (f.cursor) conds.push(lt(users.id, f.cursor));
    if (f.q) {
      const like = `%${escapeLike(f.q)}%`;
      conds.push(
        or(ilike(users.email, like), ilike(userProfiles.username, like), ilike(userProfiles.displayName, like)),
      );
    }
    const rows = await this.base(tx)
      .where(and(...conds))
      .orderBy(desc(users.id))
      .limit(f.limit + 1);
    const items = rows.slice(0, f.limit).map((r) => toModel(r.u, r.p));
    return { items, nextCursor: rows.length > f.limit ? items[items.length - 1]!.id : null };
  }

  async counts(tx?: Tx): Promise<UserCounts> {
    const [c] = await executor(this.db, tx)
      .select({
        total: sql<number>`count(*)::int`,
        readers: sql<number>`count(*) filter (where ${users.role} = 'reader')::int`,
        creators: sql<number>`count(*) filter (where ${users.role} = 'creator')::int`,
        admins: sql<number>`count(*) filter (where ${users.role} = 'admin')::int`,
        suspended: sql<number>`count(*) filter (where ${users.status} = 'suspended')::int`,
        newLast7Days: sql<number>`count(*) filter (where ${users.createdAt} > now() - interval '7 days')::int`,
      })
      .from(users)
      .where(isNull(users.deletedAt));
    return c!;
  }
}
