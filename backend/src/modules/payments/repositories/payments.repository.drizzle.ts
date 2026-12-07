import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { paymentEvents, payments, purchases, tips } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { NewPayment, Payment, PaymentStatus, ProviderEventRecord } from '../models/payment.model';
import type { PaymentsRepository } from './payments.repository';

type Row = typeof payments.$inferSelect;
const toModel = (r: Row): Payment => ({
  id: r.id,
  userId: r.userId,
  provider: r.provider,
  reference: r.reference,
  kind: r.kind,
  creatorId: r.creatorId,
  storyId: r.storyId,
  amountMinor: r.amountMinor,
  currency: r.currency,
  providerFeeMinor: r.providerFeeMinor,
  status: r.status,
  message: r.message,
  paidAt: r.paidAt,
  createdAt: r.createdAt,
});

@Injectable()
export class DrizzlePaymentsRepository implements PaymentsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(input: NewPayment, tx?: Tx) {
    const [row] = await executor(this.db, tx).insert(payments).values(input).returning();
    return toModel(row!);
  }

  async findByReference(provider: string, reference: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select()
      .from(payments)
      .where(and(eq(payments.provider, provider), eq(payments.reference, reference)));
    return row ? toModel(row) : null;
  }

  async lockByReference(provider: string, reference: string, tx: Tx) {
    const [row] = await executor(this.db, tx)
      .select()
      .from(payments)
      .where(and(eq(payments.provider, provider), eq(payments.reference, reference)))
      .for('update');
    return row ? toModel(row) : null;
  }

  async lockById(id: string, tx: Tx) {
    const [row] = await executor(this.db, tx).select().from(payments).where(eq(payments.id, id)).for('update');
    return row ? toModel(row) : null;
  }

  async refundPurchase(paymentId: string, at: Date, tx: Tx) {
    await executor(this.db, tx)
      .update(purchases)
      .set({ refundedAt: at })
      .where(and(eq(purchases.paymentId, paymentId), isNull(purchases.refundedAt)));
  }

  async markPaid(id: string, p: { providerFeeMinor: bigint | null; paidAt: Date; raw: unknown }, tx: Tx) {
    await executor(this.db, tx)
      .update(payments)
      .set({ status: 'succeeded', providerFeeMinor: p.providerFeeMinor, paidAt: p.paidAt, raw: p.raw })
      .where(eq(payments.id, id));
  }

  async setStatus(id: string, status: PaymentStatus, raw: unknown, tx: Tx) {
    await executor(this.db, tx).update(payments).set({ status, raw }).where(eq(payments.id, id));
  }

  async recordEvent(e: ProviderEventRecord, tx: Tx) {
    const rows = await executor(this.db, tx)
      .insert(paymentEvents)
      .values({ provider: e.provider, providerEventId: e.providerEventId, type: e.type, payload: e.payload })
      .onConflictDoNothing()
      .returning({ id: paymentEvents.id });
    return rows.length > 0;
  }

  async markEventProcessed(provider: string, providerEventId: string, tx: Tx) {
    await executor(this.db, tx)
      .update(paymentEvents)
      .set({ processedAt: new Date() })
      .where(and(eq(paymentEvents.provider, provider), eq(paymentEvents.providerEventId, providerEventId)));
  }

  async hasPurchase(userId: string, storyId: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select({ id: purchases.id })
      .from(purchases)
      .where(and(eq(purchases.userId, userId), eq(purchases.storyId, storyId), isNull(purchases.refundedAt)))
      .limit(1);
    return !!row;
  }

  async createPurchase(p: { userId: string; storyId: string; paymentId: string; priceMinor: bigint; currency: string }, tx: Tx) {
    const rows = await executor(this.db, tx).insert(purchases).values(p).onConflictDoNothing().returning({ id: purchases.id });
    return rows.length > 0;
  }

  async createTip(
    t: { fromUserId: string; creatorId: string; storyId: string | null; paymentId: string; amountMinor: bigint; currency: string; message: string | null },
    tx: Tx,
  ) {
    await executor(this.db, tx).insert(tips).values(t);
  }
}
