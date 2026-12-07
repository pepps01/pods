import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, inArray, isNull, lt, or, sql, sum, type SQL } from 'drizzle-orm';
import { ledgerEntries, payments, stories, userProfiles, wallets, withdrawals } from '../../../db/schema';
import { alias } from 'drizzle-orm/pg-core';
import { DB, type Db } from '../../../platform/db/db.module';
import type { PaymentKind, PaymentStatus } from '../models/payment.model';
import type { AdminPaymentRow, EarningsRepository, StatementLine } from './earnings.repository';

const signed = sql`case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end`;
const SALE_REFS = ['purchase', 'tip'];

@Injectable()
export class DrizzleEarningsRepository implements EarningsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private cleared() {
    return alias(ledgerEntries, 'cleared');
  }

  async lifetime(walletId: string) {
    const [row] = await this.db
      .select({ total: sum(ledgerEntries.amountMinor) })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.walletId, walletId), eq(ledgerEntries.direction, 'credit'), inArray(ledgerEntries.refType, SALE_REFS)));
    return BigInt(row?.total ?? '0');
  }

  async nextRelease(walletId: string) {
    const cleared = this.cleared();
    const uncleared = and(
      eq(ledgerEntries.walletId, walletId),
      eq(ledgerEntries.bucket, 'pending'),
      eq(ledgerEntries.direction, 'credit'),
      isNull(cleared.id),
    );
    const base = () =>
      this.db
        .select({ first: sql<Date | string | null>`min(${ledgerEntries.availableAt})` })
        .from(ledgerEntries)
        .leftJoin(cleared, and(eq(cleared.refType, 'clearing'), eq(cleared.refId, ledgerEntries.id), eq(cleared.direction, 'debit')));
    const [first] = await base().where(uncleared);
    if (!first?.first) return null;
    const at = new Date(first.first); // raw aggregates come back as strings
    const [total] = await this.db
      .select({ total: sum(ledgerEntries.amountMinor) })
      .from(ledgerEntries)
      .leftJoin(cleared, and(eq(cleared.refType, 'clearing'), eq(cleared.refId, ledgerEntries.id), eq(cleared.direction, 'debit')))
      .where(and(uncleared, lt(ledgerEntries.availableAt, new Date(at.getTime() + 86_400_000))));
    return { amountMinor: BigInt(total?.total ?? '0'), at };
  }

  async storyEarnings(walletId: string, limit: number) {
    const rows = await this.db
      .select({
        id: stories.id,
        slug: stories.slug,
        title: stories.title,
        coverColor: stories.coverColor,
        sales: sql<number>`count(*) filter (where ${payments.kind} = 'purchase')`.mapWith(Number),
        tips: sql<number>`count(*) filter (where ${payments.kind} = 'tip')`.mapWith(Number),
        earned: sum(ledgerEntries.amountMinor),
      })
      .from(ledgerEntries)
      .innerJoin(payments, eq(payments.id, ledgerEntries.refId))
      .innerJoin(stories, eq(stories.id, payments.storyId))
      .where(and(eq(ledgerEntries.walletId, walletId), eq(ledgerEntries.direction, 'credit'), inArray(ledgerEntries.refType, SALE_REFS)))
      .groupBy(stories.id)
      .orderBy(desc(sum(ledgerEntries.amountMinor)))
      .limit(limit);
    return rows.map((r) => ({
      story: { id: r.id, slug: r.slug, title: r.title, coverColor: r.coverColor },
      sales: r.sales,
      tips: r.tips,
      earnedMinor: BigInt(r.earned ?? '0'),
    }));
  }

  async statement(walletId: string, after: { at: Date; id: string } | undefined, limit: number): Promise<StatementLine[]> {
    const cleared = this.cleared();
    const rows = await this.db
      .select({
        e: ledgerEntries,
        currency: wallets.currency,
        storyId: stories.id,
        storySlug: stories.slug,
        storyTitle: stories.title,
        payer: userProfiles.displayName,
        withdrawalStatus: withdrawals.status,
        clearedId: cleared.id,
      })
      .from(ledgerEntries)
      .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
      .leftJoin(payments, and(inArray(ledgerEntries.refType, [...SALE_REFS, 'refund']), eq(payments.id, ledgerEntries.refId)))
      .leftJoin(stories, eq(stories.id, payments.storyId))
      .leftJoin(userProfiles, eq(userProfiles.userId, payments.userId))
      .leftJoin(withdrawals, and(inArray(ledgerEntries.refType, ['withdrawal', 'withdrawal_reversal']), eq(withdrawals.id, ledgerEntries.refId)))
      .leftJoin(cleared, and(eq(cleared.refType, 'clearing'), eq(cleared.refId, ledgerEntries.id), eq(cleared.direction, 'debit')))
      .where(
        and(
          eq(ledgerEntries.walletId, walletId),
          inArray(ledgerEntries.refType, [...SALE_REFS, 'withdrawal', 'withdrawal_reversal', 'refund']),
          after
            ? or(lt(ledgerEntries.createdAt, after.at), and(eq(ledgerEntries.createdAt, after.at), lt(ledgerEntries.id, after.id)))
            : undefined,
        ),
      )
      .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
      .limit(limit);
    return rows.map((r) => {
      const type =
        r.e.refType === 'purchase'
          ? 'sale'
          : r.e.refType === 'tip'
            ? 'tip'
            : r.e.refType === 'refund'
              ? 'refund'
              : r.e.refType === 'withdrawal'
                ? 'withdrawal'
                : 'withdrawal_returned';
      return {
        id: r.e.id,
        type,
        amountMinor: r.e.amountMinor,
        direction: r.e.direction === 'credit' ? 'in' : 'out',
        currency: r.currency,
        story: r.storyId ? { id: r.storyId, slug: r.storySlug, title: r.storyTitle ?? '' } : null,
        from: r.payer,
        pendingUntil: r.e.bucket === 'pending' && !r.clearedId ? r.e.availableAt : null,
        withdrawalStatus: r.withdrawalStatus,
        createdAt: r.e.createdAt,
      } satisfies StatementLine;
    });
  }

  async adminPayments(f: { status?: PaymentStatus; kind?: PaymentKind; reference?: string }, after: { at: Date; id: string } | undefined, limit: number) {
    const payer = alias(userProfiles, 'payer');
    const creator = alias(userProfiles, 'creator');
    const where: (SQL | undefined)[] = [
      f.status ? eq(payments.status, f.status) : undefined,
      f.kind ? eq(payments.kind, f.kind) : undefined,
      f.reference ? eq(payments.reference, f.reference) : undefined,
      after ? or(lt(payments.createdAt, after.at), and(eq(payments.createdAt, after.at), lt(payments.id, after.id))) : undefined,
    ];
    const rows = await this.db
      .select({
        p: payments,
        payerName: payer.displayName,
        payerUsername: payer.username,
        creatorName: creator.displayName,
        creatorUsername: creator.username,
        storySlug: stories.slug,
        storyTitle: stories.title,
      })
      .from(payments)
      .innerJoin(payer, eq(payer.userId, payments.userId))
      .innerJoin(creator, eq(creator.userId, payments.creatorId))
      .leftJoin(stories, eq(stories.id, payments.storyId))
      .where(and(...where))
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(limit);
    return rows.map(
      (r): AdminPaymentRow => ({
        id: r.p.id,
        userId: r.p.userId,
        provider: r.p.provider,
        reference: r.p.reference,
        kind: r.p.kind,
        creatorId: r.p.creatorId,
        storyId: r.p.storyId,
        amountMinor: r.p.amountMinor,
        currency: r.p.currency,
        providerFeeMinor: r.p.providerFeeMinor,
        status: r.p.status,
        message: r.p.message,
        paidAt: r.p.paidAt,
        createdAt: r.p.createdAt,
        payer: { id: r.p.userId, username: r.payerUsername, displayName: r.payerName },
        creator: { id: r.p.creatorId, username: r.creatorUsername, displayName: r.creatorName },
        story: r.p.storyId ? { id: r.p.storyId, slug: r.storySlug, title: r.storyTitle ?? '' } : null,
      }),
    );
  }

  async revenueSince(since: Date) {
    const [gross] = await this.db
      .select({ total: sum(payments.amountMinor), n: count() })
      .from(payments)
      .where(and(eq(payments.status, 'succeeded'), gte(payments.paidAt, since)));
    const [platform] = await this.db
      .select({ total: sql<string | null>`sum(${signed})` })
      .from(ledgerEntries)
      .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
      .where(and(eq(wallets.ownerType, 'platform'), inArray(ledgerEntries.refType, SALE_REFS), gte(ledgerEntries.createdAt, since)));
    return {
      grossMinor: BigInt(gross?.total ?? '0'),
      platformMinor: BigInt(platform?.total ?? '0'),
      count: gross?.n ?? 0,
    };
  }

  async creatorLiability() {
    const [row] = await this.db
      .select({ total: sql<string | null>`sum(${wallets.availableMinor} + ${wallets.pendingMinor})` })
      .from(wallets)
      .where(inArray(wallets.ownerType, ['creator', 'payouts']));
    return BigInt(row?.total ?? '0');
  }
}

