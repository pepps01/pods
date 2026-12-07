import { Inject, Injectable } from '@nestjs/common';
import { isAdmin, type Actor } from '../../../platform/auth/actor';
import type { Story } from '../../stories/models/story.model';
import { PAYMENTS_REPOSITORY, type PaymentsRepository } from '../repositories/payments.repository';

/**
 * Who may read which segments (BUILD_PLAN "Paid content"). The reader asks here before
 * sending any segment text; locked segments never leave the server.
 */
@Injectable()
export class EntitlementsService {
  constructor(@Inject(PAYMENTS_REPOSITORY) private readonly payments: PaymentsRepository) {}

  /** Segments before the paywall. */
  freeSegments(story: Pick<Story, 'access' | 'freeSegments' | 'segmentCount'>): number {
    if (story.access === 'free') return story.segmentCount;
    if (story.access === 'paid') return 0;
    return Math.min(story.freeSegments, story.segmentCount);
  }

  /** Free stories, the writer, admins, and readers who bought it. */
  async unlocked(actor: Actor | null, story: Pick<Story, 'id' | 'access' | 'creatorId'>): Promise<boolean> {
    if (story.access === 'free') return true;
    if (!actor) return false;
    if (actor.id === story.creatorId || isAdmin(actor)) return true;
    return this.payments.hasPurchase(actor.id, story.id);
  }
}
