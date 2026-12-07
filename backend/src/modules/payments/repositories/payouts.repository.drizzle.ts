import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, lt, lte, or, sql, sum, type SQL } from 'drizzle-orm';
import { payoutAccounts, userProfiles, withdrawals } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { NewWithdrawal, PayoutAccount, Withdrawal, WithdrawalStatus } from '../models/payment.model';
import type { PayoutsRepository, WithdrawalPatch } from './payouts.repository';

const toAccount = (r: typeof payoutAccounts.$inferSelect): PayoutAccount => ({
  id: r.id,
  creatorId: r.creatorId,
  provider: r.provider,
  bankCode: r.bankCode,
  bankName: r.bankName,
  accountLast4: r.accountLast4,
  accountName: r.accountName,
  recipientCode: r.recipientCode,
  verifiedAt: r.verifiedAt,
});

const toWithdrawal = (r: typeof withdrawals.$inferSelect): Withdrawal => ({ ...r });

const before = (after: { at: Date; id: string } | undefined): SQL | undefined =>
  after
    ? or(lt(withdrawals.createdAt, after.at), and(eq(withdrawals.createdAt, after.at), lt(withdrawals.id, after.id)))
    : undefined;

@Injectable()
export class DrizzlePayoutsRepository implements PayoutsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findAccount(creatorId: string) {
    const [row] = await this.db.select().from(payoutAccounts).where(eq(payoutAccounts.creatorId, creatorId));
    return row ? toAccount(row) : null;
  }

  async saveAccount(a: Omit<PayoutAccount, 'id'>) {
    const [row] = await this.db
      .insert(payoutAccounts)
      .values(a)
      .onConflictDoUpdate({
        target: payoutAccounts.creatorId,
        set: {
          provider: a.provider,
          bankCode: a.bankCode,
          bankName: a.bankName,
          accountLast4: a.accountLast4,
          accountName: a.accountName,
          recipientCode: a.recipientCode,
          verifiedAt: a.verifiedAt,
          updatedAt: new Date(),
        },
      })
      .returning();
    return toAccount(row!);
  }

  async createWithdrawal(w: NewWithdrawal, tx: Tx) {
    const [row] = await executor(this.db, tx).insert(withdrawals).values(w).returning();
    return toWithdrawal(row!);
  }

  async findWithdrawal(id: string) {
    const [row] = await this.db.select().from(withdrawals).where(eq(withdrawals.id, id));
    return row ? toWithdrawal(row) : null;
  }

  async lockByReference(provider: string, reference: string, tx: Tx) {
    const [row] = await executor(this.db, tx)
      .select()
      .from(withdrawals)
      .where(and(eq(withdrawals.provider, provider), eq(withdrawals.reference, reference)))
      .for('update');
    return row ? toWithdrawal(row) : null;
  }

  async update(id: string, patch: WithdrawalPatch, tx?: Tx) {
    await executor(this.db, tx)
      .update(withdrawals)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(withdrawals.id, id));
  }

  async claim(now: Date, limit: number, id?: string) {
    const due = this.db
      .select({ id: withdrawals.id })
      .from(withdrawals)
      .where(and(eq(withdrawals.status, 'requested'), lte(withdrawals.nextAttemptAt, now), id ? eq(withdrawals.id, id) : undefined))
      .orderBy(asc(withdrawals.nextAttemptAt))
      .limit(limit)
      .for('update', { skipLocked: true });
    const rows = await this.db
      .update(withdrawals)
      .set({ status: 'processing', attempts: sql`${withdrawals.attempts} + 1`, nextAttemptAt: null, updatedAt: now })
      .where(inArray(withdrawals.id, due))
      .returning();
    return rows.map(toWithdrawal);
  }

  async staleProcessing(cutoff: Date, limit: number) {
    const rows = await this.db
      .select()
      .from(withdrawals)
      .where(and(eq(withdrawals.status, 'processing'), lt(withdrawals.updatedAt, cutoff)))
      .orderBy(asc(withdrawals.updatedAt))
      .limit(limit);
    return rows.map(toWithdrawal);
  }

  async inFlight(creatorId: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .select()
      .from(withdrawals)
      .where(and(eq(withdrawals.creatorId, creatorId), inArray(withdrawals.status, ['requested', 'processing'])));
    return rows.map(toWithdrawal);
  }

  async sumPaid(creatorId: string) {
    const [row] = await this.db
      .select({ total: sum(withdrawals.amountMinor) })
      .from(withdrawals)
      .where(and(eq(withdrawals.creatorId, creatorId), eq(withdrawals.status, 'paid')));
    return BigInt(row?.total ?? '0');
  }

  async listByCreator(creatorId: string, after: { at: Date; id: string } | undefined, limit: number) {
    const rows = await this.db
      .select()
      .from(withdrawals)
      .where(and(eq(withdrawals.creatorId, creatorId), before(after)))
      .orderBy(desc(withdrawals.createdAt), desc(withdrawals.id))
      .limit(limit);
    return rows.map(toWithdrawal);
  }

  async listAll(status: WithdrawalStatus | undefined, after: { at: Date; id: string } | undefined, limit: number) {
    const rows = await this.db
      .select({ w: withdrawals, username: userProfiles.username, displayName: userProfiles.displayName })
      .from(withdrawals)
      .innerJoin(userProfiles, eq(userProfiles.userId, withdrawals.creatorId))
      .where(and(status ? eq(withdrawals.status, status) : undefined, before(after)))
      .orderBy(desc(withdrawals.createdAt), desc(withdrawals.id))
      .limit(limit);
    return rows.map((r) => ({ ...toWithdrawal(r.w), creator: { id: r.w.creatorId, username: r.username, displayName: r.displayName } }));
  }

  async countByStatus() {
    const rows = await this.db.select({ status: withdrawals.status, n: count() }).from(withdrawals).groupBy(withdrawals.status);
    const out: Record<WithdrawalStatus, number> = { requested: 0, processing: 0, paid: 0, failed: 0 };
    for (const r of rows) out[r.status] = r.n;
    return out;
  }
}
