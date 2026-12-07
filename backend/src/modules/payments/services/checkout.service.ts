import { Inject, Injectable } from '@nestjs/common';
import { uuidv7 } from 'uuidv7';
import type { Actor } from '../../../platform/auth/actor';
import { ENV, type Env } from '../../../platform/config/config.module';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../../../platform/payments/payment-provider.port';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { canReadStory } from '../../stories/services/story-access';
import { UsersService } from '../../users/services/users.service';
import type { NewPayment } from '../models/payment.model';
import { PAYMENTS_REPOSITORY, type PaymentsRepository } from '../repositories/payments.repository';

export type CheckoutInput = (
  | { kind: 'purchase'; storyId: string }
  | { kind: 'tip'; creatorId: string; storyId?: string; amountMinor: bigint; message?: string }
) & { returnTo?: 'web' | 'app' };

/** Starts a payment. Nothing is unlocked here: only a confirmed charge does that. */
@Injectable()
export class CheckoutService {
  constructor(
    @Inject(PAYMENTS_REPOSITORY) private readonly payments: PaymentsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(ENV) private readonly env: Env,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
  ) {}

  private async purchase(actor: Actor, storyId: string): Promise<Omit<NewPayment, 'userId' | 'provider' | 'reference'>> {
    const story = await this.stories.findById(storyId);
    if (!story || !canReadStory(actor, story)) throw new NotFoundError('story');
    if (story.status !== 'published') throw new ValidationError({ storyId: ['This story is not on sale yet'] });
    if (story.access === 'free' || !story.priceMinor) throw new ValidationError({ storyId: ['This story is free'] });
    if (story.creatorId === actor.id) throw new ValidationError({ storyId: ['You wrote this story'] });
    if (await this.payments.hasPurchase(actor.id, story.id)) throw new ConflictError('already_owned', 'You already own this story');
    return { kind: 'purchase', creatorId: story.creatorId, storyId: story.id, amountMinor: story.priceMinor, currency: story.currency, message: null };
  }

  private async tip(actor: Actor, input: Extract<CheckoutInput, { kind: 'tip' }>): Promise<Omit<NewPayment, 'userId' | 'provider' | 'reference'>> {
    const creator = await this.users.getById(input.creatorId);
    if (creator.status !== 'active' || (creator.role !== 'creator' && creator.role !== 'admin')) {
      throw new ValidationError({ creatorId: ['Only writers can receive tips'] });
    }
    if (creator.id === actor.id) throw new ValidationError({ creatorId: ['You cannot tip yourself'] });
    let storyId: string | null = null;
    if (input.storyId) {
      const story = await this.stories.findById(input.storyId);
      if (!story || story.creatorId !== creator.id || !canReadStory(actor, story)) throw new NotFoundError('story');
      storyId = story.id;
    }
    return { kind: 'tip', creatorId: creator.id, storyId, amountMinor: input.amountMinor, currency: 'NGN', message: input.message?.trim() || null };
  }

  async start(actor: Actor, input: CheckoutInput): Promise<{ reference: string; authorizationUrl: string }> {
    await this.limiter.consume(`checkout:user:${actor.id}`, 10, 600, 'Too many payment attempts. Wait a few minutes and try again.');
    const details = input.kind === 'purchase' ? await this.purchase(actor, input.storyId) : await this.tip(actor, input);
    const payer = await this.users.getById(actor.id);
    const reference = `pods_${uuidv7().replaceAll('-', '')}`;
    const payment = await this.payments.create({ ...details, userId: actor.id, provider: this.provider.name, reference });
    try {
      const { authorizationUrl } = await this.provider.initCheckout({
        reference,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        email: payer.email,
        callbackUrl: `${this.env.WEB_ORIGIN}/payments/return?reference=${encodeURIComponent(reference)}${input.returnTo === 'app' ? '&app=1' : ''}`,
        metadata: { paymentId: payment.id, kind: payment.kind, ...(payment.storyId && { storyId: payment.storyId }) },
      });
      return { reference, authorizationUrl };
    } catch {
      throw new AppError('payment_provider_unavailable', 'Payments are not available right now. Try again in a moment.', 503);
    }
  }
}
