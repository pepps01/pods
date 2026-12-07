import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, isNull, lte, sql } from 'drizzle-orm';
import { ledgerEntries, reconciliationRuns, wallets } from '../../../db/schema';
import { alias } from 'drizzle-orm/pg-core';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { DueCredit, LedgerEntry, LedgerLine, ReconciliationRun, Wallet, WalletOwner } from '../models/payment.model';
import type { LedgerRepository } from './ledger.repository';

type Owner = { type: WalletOwner; id: string };
const toWallet = (r: typeof wallets.$inferSelect): Wallet => ({
  id: r.id,
  ownerType: r.ownerType,
  ownerId: r.ownerId,
  currency: r.currency,
  availableMinor: r.availableMinor,
  pendingMinor: r.pendingMinor,
});

@Injectable()
export class DrizzleLedgerRepository implements LedgerRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findWallet(owner: Owner, currency: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select()
      .from(wallets)
      .where(and(eq(wallets.ownerType, owner.type), eq(wallets.ownerId, owner.id), eq(wallets.currency, currency)));
    return row ? toWallet(row) : null;
  }

  async wallet(owner: Owner, currency: string, tx: Tx) {
    await executor(this.db, tx)
      .insert(wallets)
      .values({ ownerType: owner.type, ownerId: owner.id, currency })
      .onConflictDoNothing();
    return (await this.findWallet(owner, currency, tx))!;
  }

  async append(txnId: string, entries: (Omit<LedgerLine, 'owner'> & { walletId: string })[], ref: { type: string; id: string }, tx: Tx) {
    const db = executor(this.db, tx);
    await db.insert(ledgerEntries).values(
      entries.map((e) => ({
        txnId,
        walletId: e.walletId,
        direction: e.direction,
        amountMinor: e.amountMinor,
        bucket: e.bucket,
        refType: ref.type,
        refId: ref.id,
        availableAt: e.availableAt ?? null,
      })),
    );
    // Cached balance per bucket = credits − debits. Sorted by wallet id so concurrent
    // transactions lock wallets in the same order and cannot deadlock.
    const sorted = [...entries].sort((a, b) => (a.walletId < b.walletId ? -1 : 1));
    for (const e of sorted) {
      const delta = e.direction === 'credit' ? e.amountMinor : -e.amountMinor;
      const col = e.bucket === 'available' ? wallets.availableMinor : wallets.pendingMinor;
      await db
        .update(wallets)
        .set(e.bucket === 'available' ? { availableMinor: sql`${col} + ${delta}` } : { pendingMinor: sql`${col} + ${delta}` })
        .where(eq(wallets.id, e.walletId));
    }
  }

  async entriesByRef(refType: string, refId: string, tx?: Tx): Promise<LedgerEntry[]> {
    const rows = await executor(this.db, tx)
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.refType, refType), eq(ledgerEntries.refId, refId)))
      .orderBy(asc(ledgerEntries.createdAt), asc(ledgerEntries.id));
    return rows.map((r) => ({ ...r, availableAt: r.availableAt }));
  }

  async lockWallet(walletId: string, tx: Tx) {
    const [row] = await executor(this.db, tx).select().from(wallets).where(eq(wallets.id, walletId)).for('update');
    if (!row) throw new Error(`wallet ${walletId} not found`);
    return toWallet(row);
  }

  async dueCredits(now: Date, limit: number): Promise<DueCredit[]> {
    const cleared = alias(ledgerEntries, 'cleared');
    const rows = await this.db
      .select({ entryId: ledgerEntries.id, creatorId: wallets.ownerId, amountMinor: ledgerEntries.amountMinor })
      .from(ledgerEntries)
      .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
      .leftJoin(
        cleared,
        and(eq(cleared.refType, 'clearing'), eq(cleared.refId, ledgerEntries.id), eq(cleared.direction, 'debit')),
      )
      .where(
        and(
          eq(ledgerEntries.bucket, 'pending'),
          eq(ledgerEntries.direction, 'credit'),
          lte(ledgerEntries.availableAt, now),
          eq(wallets.ownerType, 'creator'),
          isNull(cleared.id),
        ),
      )
      .orderBy(asc(ledgerEntries.availableAt))
      .limit(limit);
    return rows;
  }

  async walletSums() {
    const sums = this.db
      .select({
        walletId: ledgerEntries.walletId,
        available: sql<string>`coalesce(sum(case when ${ledgerEntries.bucket} = 'available' then (case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end) else 0 end), 0)`.as('available'),
        pending: sql<string>`coalesce(sum(case when ${ledgerEntries.bucket} = 'pending' then (case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end) else 0 end), 0)`.as('pending'),
      })
      .from(ledgerEntries)
      .groupBy(ledgerEntries.walletId)
      .as('sums');
    const rows = await this.db
      .select({ w: wallets, available: sums.available, pending: sums.pending })
      .from(wallets)
      .leftJoin(sums, eq(sums.walletId, wallets.id));
    return rows.map((r) => ({
      wallet: toWallet(r.w),
      ledgerAvailable: BigInt(r.available ?? '0'),
      ledgerPending: BigInt(r.pending ?? '0'),
    }));
  }

  async unbalancedTxns() {
    const rows = await this.db
      .select({ txnId: ledgerEntries.txnId })
      .from(ledgerEntries)
      .groupBy(ledgerEntries.txnId)
      .having(sql`sum(case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end) <> 0`)
      .limit(100);
    return rows.map((r) => r.txnId);
  }

  async countEntries() {
    const [row] = await this.db.select({ n: count() }).from(ledgerEntries);
    return row?.n ?? 0;
  }

  async saveReconciliation(run: Omit<ReconciliationRun, 'id' | 'ranAt'>) {
    const [row] = await this.db.insert(reconciliationRuns).values(run).returning();
    return row!;
  }

  async latestReconciliation() {
    const [row] = await this.db.select().from(reconciliationRuns).orderBy(desc(reconciliationRuns.ranAt)).limit(1);
    return row ?? null;
  }
}
