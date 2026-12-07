import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { canReadStory } from '../../stories/services/story-access';
import { UsersService } from '../../users/services/users.service';
import type { ReportReason, ReportTarget } from '../models/social.model';
import { COMMENTS_REPOSITORY, type CommentsRepository } from '../repositories/comments.repository';
import { REPORTS_REPOSITORY, type ReportsRepository } from '../repositories/reports.repository';

/** Readers flag stories, comments or accounts; admins work the queue (PRD §6.3). */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(REPORTS_REPOSITORY) private readonly reports: ReportsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(COMMENTS_REPOSITORY) private readonly comments: CommentsRepository,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Who owns the reported thing, so people cannot report themselves. */
  private async ownerOf(actor: Actor, type: ReportTarget, id: string): Promise<string> {
    if (type === 'story') {
      const story = await this.stories.findById(id);
      if (!story || !canReadStory(actor, story)) throw new NotFoundError('story');
      return story.creatorId;
    }
    if (type === 'comment') {
      const c = await this.comments.findById(id);
      if (!c || c.deletedAt) throw new NotFoundError('comment');
      return c.userId;
    }
    return (await this.users.getById(id)).id;
  }

  async create(actor: Actor, input: { targetType: ReportTarget; targetId: string; reason: ReportReason; details?: string }) {
    await this.limiter.consume(`report:user:${actor.id}`, 20, 3600, 'You have sent a lot of reports. Try again later.');
    if ((await this.ownerOf(actor, input.targetType, input.targetId)) === actor.id) {
      throw new ValidationError({ targetId: ['You cannot report your own content'] });
    }
    await this.reports.create({
      reporterId: actor.id,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      details: input.details?.trim() || null,
    });
  }
}
