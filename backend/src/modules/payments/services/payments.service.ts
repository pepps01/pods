import { Inject, Injectable, Logger } from '@nestjs/common';
import { isAdmin, type Actor } from '../../../platform/auth/actor';
import { ENV, type Env } from '../../../platform/config/config.module';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { AppError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../../../platform/http/app-error';
import { MqService } from '../../../platform/mq/mq.service';
import { FakeProvider } from '../../../platform/payments/fake.provider';
import { PAYMENT_PROVIDER, type PaymentProvider, type ProviderCharge } from '../../../platform/payments/payment-provider.port';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { UsersService } from '../../users/services/users.service';
import { saleLines, splitSale, type Payment } from '../models/payment.model';
import { PAYMENTS_REPOSITORY, type PaymentsRepository } from '../repositories/payments.repository';
import { LedgerService } from './ledger.service';
import { WithdrawalsService, type TransferOutcome } from './withdrawals.service';

const DAY_MS = 86_400_000;

export type ChargeOutcome = 'fulfilled' | 'failed' | 'duplicate' | 'ignored';

export interface PaymentView {
  payment: Payment;
  story: { id: string; slug: string | null; title: string } | null;
  creator: { id: string; username: string; displayName: string };
}

/**
 * Turns confirmed charges into purchases, tips and ledger entries. Idempotent: each
 * provider event is stored once, and the payment row is locked while it is applied.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);

  constructor(
    @Inject(PAYMENTS_REPOSITORY) private readonly payments: PaymentsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(ENV) private readonly env: Env,
    private readonly ledger: LedgerService,
    private readonly users: UsersService,
    private readonly mq: MqService,
    private readonly withdrawals: WithdrawalsService,
  ) {}

  /** POST /webhooks/:provider. Throws 401 on a bad signature so the provider retries nothing forged. */
  async handleWebhook(
    providerName: string,
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<ChargeOutcome | TransferOutcome> {
    if (providerName !== this.provider.name) throw new NotFoundError('webhook');
    const result = this.provider.verifyWebhook(rawBody, headers);
    if (!result.ok) throw new UnauthorizedError('Invalid webhook signature', 'invalid_signature');
    if (result.transfer) return this.withdrawals.applyTransfer(result.transfer);
    if (!result.charge) return 'ignored';
    return this.applyCharge(result.charge);
  }

  async applyCharge(charge: ProviderCharge, now = new Date()): Promise<ChargeOutcome> {
    if (charge.status === 'pending') return 'ignored';
    const { outcome, event } = await this.uow.run(async (tx) => {
      const fresh = await this.payments.recordEvent(
        { provider: this.provider.name, providerEventId: charge.eventId, type: `charge.${charge.status}`, payload: charge.raw ?? null },
        tx,
      );
      if (!fresh) return { outcome: 'duplicate' as const, event: null };
      const done = async (outcome: ChargeOutcome, event: Record<string, unknown> | null = null) => {
        await this.payments.markEventProcessed(this.provider.name, charge.eventId, tx);
        return { outcome, event };
      };

      const payment = await this.payments.lockByReference(this.provider.name, charge.reference, tx);
      if (!payment) {
        this.log.warn({ reference: charge.reference }, 'charge for an unknown payment');
        return done('ignored');
      }
      if (payment.status !== 'initiated') return done('duplicate');

      if (charge.status === 'failed') {
        await this.payments.setStatus(payment.id, 'failed', charge.raw, tx);
        return done('failed');
      }
      if (charge.amountMinor !== payment.amountMinor || charge.currency !== payment.currency) {
        this.log.error({ reference: payment.reference, expected: payment.amountMinor.toString(), got: charge.amountMinor.toString() }, 'charge amount mismatch');
        await this.payments.setStatus(payment.id, 'failed', charge.raw, tx);
        return done('failed');
      }

      await this.payments.markPaid(payment.id, { providerFeeMinor: charge.feeMinor, paidAt: now, raw: charge.raw }, tx);
      if (payment.kind === 'purchase') {
        // A double payment still settles; support can refund it (M7 admin tools).
        const fresh = await this.payments.createPurchase(
          { userId: payment.userId, storyId: payment.storyId!, paymentId: payment.id, priceMinor: payment.amountMinor, currency: payment.currency },
          tx,
        );
        if (!fresh) this.log.warn({ reference: payment.reference }, 'story was already owned; payment kept for refund');
      } else {
        await this.payments.createTip(
          {
            fromUserId: payment.userId,
            creatorId: payment.creatorId,
            storyId: payment.storyId,
            paymentId: payment.id,
            amountMinor: payment.amountMinor,
            currency: payment.currency,
            message: payment.message,
          },
          tx,
        );
      }
      const split = splitSale(payment.amountMinor, charge.feeMinor ?? 0n, this.env.PLATFORM_FEE_BPS);
      const availableAt = new Date(now.getTime() + this.env.EARNINGS_PENDING_DAYS * DAY_MS);
      await this.ledger.post(saleLines(payment.creatorId, split, availableAt), { type: payment.kind, id: payment.id }, payment.currency, tx);
      return done('fulfilled', {
        paymentId: payment.id,
        kind: payment.kind,
        payerId: payment.userId,
        creatorId: payment.creatorId,
        storyId: payment.storyId,
        amountMinor: payment.amountMinor.toString(),
        message: payment.message,
      });
    });
    if (event && !this.mq.publish('payment.succeeded', event)) {
      this.log.warn(`payment.succeeded for ${charge.reference} not sent: broker unavailable`);
    }
    return outcome;
  }

  private async view(payment: Payment): Promise<PaymentView> {
    const story = payment.storyId ? await this.stories.findById(payment.storyId) : null;
    const creator = await this.users.getById(payment.creatorId);
    return {
      payment,
      story: story && { id: story.id, slug: story.slug, title: story.title },
      creator: { id: creator.id, username: creator.profile.username, displayName: creator.profile.displayName },
    };
  }

  /**
   * The payer's view after returning from checkout. If the webhook has not arrived yet,
   * asks the provider directly (a server-side verify), so the story unlocks at once.
   */
  async result(actor: Actor, reference: string): Promise<PaymentView> {
    let payment = await this.payments.findByReference(this.provider.name, reference);
    if (!payment || (payment.userId !== actor.id && !isAdmin(actor))) throw new NotFoundError('payment');
    if (payment.status === 'initiated') {
      const charge = await this.provider.fetchCharge(reference).catch((e: unknown) => {
        this.log.warn(`verify ${reference} failed: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      });
      if (charge && charge.status !== 'pending') {
        await this.applyCharge(charge);
        payment = (await this.payments.findByReference(this.provider.name, reference))!;
      }
    }
    return this.view(payment);
  }

  // ── Development fake checkout ──────────────────────────────────────────
  private fake(): FakeProvider {
    if (!(this.provider instanceof FakeProvider)) throw new ForbiddenError('The test checkout is only available with PAYMENT_PROVIDER=fake');
    return this.provider;
  }

  async fakeCheckout(reference: string): Promise<PaymentView> {
    this.fake();
    const payment = await this.payments.findByReference(this.provider.name, reference);
    if (!payment) throw new NotFoundError('payment');
    return this.view(payment);
  }

  /** What a provider would do when the payer pays (or gives up): send a signed webhook. */
  async fakeComplete(reference: string, outcome: 'success' | 'failed'): Promise<ChargeOutcome | TransferOutcome> {
    const fake = this.fake();
    const payment = await this.payments.findByReference(this.provider.name, reference);
    if (!payment) throw new NotFoundError('payment');
    if (payment.status !== 'initiated') throw new ValidationError({ reference: ['This payment is already finished'] });
    const { raw, headers } = fake.signedWebhook(outcome, payment);
    const result = await this.handleWebhook(fake.name, raw, headers);
    if (result === 'ignored') throw new AppError('unexpected', 'The test payment was not applied', 500);
    return result;
  }
}
