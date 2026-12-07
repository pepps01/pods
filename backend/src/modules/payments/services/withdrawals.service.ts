import { Inject, Injectable, Logger } from '@nestjs/common';
import { uuidv7 } from 'uuidv7';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { ConflictError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import { MqService } from '../../../platform/mq/mq.service';
import {
  estimateTransferFee,
  PAYMENT_PROVIDER,
  type PaymentProvider,
  type ProviderTransfer,
} from '../../../platform/payments/payment-provider.port';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import {
  nextAttempt,
  payoutSettledLines,
  withdrawalLines,
  withdrawalReversalLines,
  type Withdrawal,
  type WithdrawalStatus,
} from '../models/payment.model';
import { PAYMENTS_REPOSITORY, type PaymentsRepository } from '../repositories/payments.repository';
import { PAYOUTS_REPOSITORY, type PayoutsRepository } from '../repositories/payouts.repository';
import { LedgerService } from './ledger.service';

/** A withdrawal still `processing` after this long is checked with the provider. */
const STALE_MS = 30 * 60_000;
const PAGE = 20;

export type TransferOutcome = 'paid' | 'failed' | 'pending' | 'duplicate' | 'ignored';

/**
 * Withdrawals. Requesting one moves the money out of the creator's balance at once (so it
 * cannot be spent twice); a job sends it to the provider; the provider's answer, by webhook
 * or by asking, marks it paid or returns the money.
 */
@Injectable()
export class WithdrawalsService {
  private readonly log = new Logger(WithdrawalsService.name);

  constructor(
    @Inject(PAYOUTS_REPOSITORY) private readonly payouts: PayoutsRepository,
    @Inject(PAYMENTS_REPOSITORY) private readonly payments: PaymentsRepository,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly ledger: LedgerService,
    private readonly limiter: RateLimiter,
    private readonly mq: MqService,
  ) {}

  async request(actor: Actor, amountMinor: bigint, now = new Date()): Promise<Withdrawal> {
    await this.limiter.consume(`withdraw:user:${actor.id}`, 5, 3600, 'Too many withdrawal requests. Try again later.');
    const account = await this.payouts.findAccount(actor.id);
    if (!account) throw new ValidationError({ account: ['Add a bank account first'] });
    if (account.provider !== this.provider.name) throw new ValidationError({ account: ['Check your bank account again before withdrawing'] });

    const withdrawal = await this.uow.run(async (tx) => {
      const wallet = await this.ledger.lockCreatorWallet(actor.id, 'NGN', tx);
      if ((await this.payouts.inFlight(actor.id, tx)).length) {
        throw new ConflictError('withdrawal_in_progress', 'You already have a withdrawal on its way. Wait for it to finish.');
      }
      if (wallet.availableMinor < amountMinor) throw new ValidationError({ amountMinor: ['That is more than your available balance'] });
      const w = await this.payouts.createWithdrawal(
        {
          creatorId: actor.id,
          walletId: wallet.id,
          amountMinor,
          currency: wallet.currency,
          provider: this.provider.name,
          // Paystack: 16–50 lowercase letters, digits, - and _.
          reference: `wd_${uuidv7().replaceAll('-', '')}`,
          recipientCode: account.recipientCode,
          bankName: account.bankName,
          accountLast4: account.accountLast4,
          accountName: account.accountName,
          nextAttemptAt: now,
        },
        tx,
      );
      await this.ledger.post(withdrawalLines(actor.id, amountMinor), { type: 'withdrawal', id: w.id }, w.currency, tx);
      return w;
    });
    // Send it now; if that fails, the payout job retries.
    await this.processDue(now, withdrawal.id).catch((e: unknown) => this.log.warn(`immediate send failed: ${String(e)}`));
    return (await this.payouts.findWithdrawal(withdrawal.id))!;
  }

  /** Job: sends due withdrawals (or just one) to the provider. */
  async processDue(now = new Date(), id?: string): Promise<number> {
    const claimed = await this.payouts.claim(now, 20, id);
    for (const w of claimed) await this.send(w, now);
    return claimed.length;
  }

  private async send(w: Withdrawal, now: Date) {
    let t: ProviderTransfer;
    try {
      t = await this.provider.initTransfer({
        reference: w.reference,
        amountMinor: w.amountMinor,
        currency: w.currency,
        recipientCode: w.recipientCode,
        reason: 'Pods earnings',
      });
    } catch (e) {
      // The provider may or may not have it. Retrying is safe: it refuses a repeated reference.
      const message = e instanceof Error ? e.message : String(e);
      this.log.warn({ reference: w.reference, attempts: w.attempts }, `transfer not sent: ${message}`);
      await this.payouts.update(w.id, { status: 'requested', failureReason: 'Waiting to retry', nextAttemptAt: nextAttempt(w.attempts, now) });
      return;
    }
    if (t.status === 'pending') {
      await this.payouts.update(w.id, { providerRef: t.transferCode, failureReason: null });
      return;
    }
    await this.applyTransfer(t);
  }

  /** Job: asks the provider about withdrawals stuck in `processing` (a lost webhook, a crash). */
  async verifyStale(now = new Date()): Promise<number> {
    const stale = await this.payouts.staleProcessing(new Date(now.getTime() - STALE_MS), 20);
    for (const w of stale) await this.verify(w, now);
    return stale.length;
  }

  private async verify(w: Withdrawal, now: Date) {
    const t = await this.provider.fetchTransfer(w.reference).catch((e: unknown) => {
      this.log.warn(`transfer verify ${w.reference} failed: ${String(e)}`);
      return undefined;
    });
    if (t === undefined) return;
    if (t === null) {
      // The provider never got it: send it again.
      await this.payouts.update(w.id, { status: 'requested', nextAttemptAt: now });
      return;
    }
    if (t.status === 'pending') await this.payouts.update(w.id, { providerRef: t.transferCode }); // touches updatedAt
    else await this.applyTransfer(t);
  }

  /** Final answer from the provider (webhook, send response or verify). Idempotent. */
  async applyTransfer(t: ProviderTransfer): Promise<TransferOutcome> {
    if (t.status === 'pending') return 'pending';
    const { outcome, event } = await this.uow.run(async (tx) => {
      const fresh = await this.payments.recordEvent(
        { provider: this.provider.name, providerEventId: t.eventId, type: `transfer.${t.status}`, payload: t.raw ?? null },
        tx,
      );
      if (!fresh) return { outcome: 'duplicate' as const, event: null };
      const done = async (outcome: TransferOutcome, event: { key: string; body: Record<string, unknown> } | null = null) => {
        await this.payments.markEventProcessed(this.provider.name, t.eventId, tx);
        return { outcome, event };
      };
      const w = await this.payouts.lockByReference(this.provider.name, t.reference, tx);
      if (!w) {
        this.log.warn({ reference: t.reference }, 'transfer for an unknown withdrawal');
        return done('ignored');
      }
      if (w.status === 'paid' || w.status === 'failed') {
        if (w.status === 'paid' && t.status === 'failed') {
          this.log.error({ reference: w.reference }, 'a paid withdrawal was reversed by the provider: needs manual review');
        }
        return done('duplicate');
      }
      const body = { withdrawalId: w.id, creatorId: w.creatorId, amountMinor: w.amountMinor.toString() };
      if (t.status === 'success') {
        await this.payouts.update(w.id, { status: 'paid', paidAt: new Date(), providerRef: t.transferCode ?? w.providerRef, failureReason: null }, tx);
        const fee = t.feeMinor ?? estimateTransferFee(w.amountMinor);
        await this.ledger.post(payoutSettledLines(w.amountMinor, fee), { type: 'withdrawal_settled', id: w.id }, w.currency, tx);
        return done('paid', { key: 'withdrawal.paid', body });
      }
      const reason = t.failureReason ?? 'The bank did not accept the transfer';
      await this.payouts.update(w.id, { status: 'failed', failureReason: reason, providerRef: t.transferCode ?? w.providerRef }, tx);
      await this.ledger.post(withdrawalReversalLines(w.creatorId, w.amountMinor), { type: 'withdrawal_reversal', id: w.id }, w.currency, tx);
      return done('failed', { key: 'withdrawal.failed', body: { ...body, reason } });
    });
    if (event && !this.mq.publish(event.key, event.body)) this.log.warn(`${event.key} for ${t.reference} not sent: broker unavailable`);
    return outcome;
  }

  async list(actor: Actor, cursor: string | undefined) {
    const rows = await this.payouts.listByCreator(actor.id, decodeKeyset(cursor), PAGE + 1);
    const items = rows.slice(0, PAGE);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > PAGE && last ? encodeKeyset(last.createdAt, last.id) : null };
  }

  async listAll(status: WithdrawalStatus | undefined, cursor: string | undefined, limit: number) {
    const rows = await this.payouts.listAll(status, decodeKeyset(cursor), limit + 1);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > limit && last ? encodeKeyset(last.createdAt, last.id) : null };
  }

  /** Waiting for an admin (out of retries), or `processing` for a while. */
  canRetry(w: Withdrawal, now = new Date()) {
    return (w.status === 'requested' && !w.nextAttemptAt) || (w.status === 'processing' && now.getTime() - w.updatedAt.getTime() > STALE_MS);
  }

  /** Admin: send a stuck withdrawal again, or ask the provider what happened to it. */
  async retry(id: string, now = new Date()): Promise<Withdrawal> {
    const w = await this.payouts.findWithdrawal(id);
    if (!w) throw new NotFoundError('withdrawal');
    if (!this.canRetry(w, now)) throw new ConflictError('not_retryable', 'This withdrawal is not stuck');
    if (w.status === 'requested') {
      await this.payouts.update(w.id, { nextAttemptAt: now, attempts: 0 });
      await this.processDue(now, w.id);
    } else {
      await this.verify(w, now);
    }
    return (await this.payouts.findWithdrawal(id))!;
  }
}
