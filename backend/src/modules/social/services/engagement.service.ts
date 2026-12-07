import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError } from '../../../platform/http/app-error';
import { MqService } from '../../../platform/mq/mq.service';
import type { Story } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { canReadStory } from '../../stories/services/story-access';
import { ENGAGEMENT_REPOSITORY, type EngagementRepository } from '../repositories/engagement.repository';

export interface EngagementState {
  likesCount: number;
  commentsCount: number;
  liked: boolean | null;
  bookmarked: boolean | null;
}

/** Likes and bookmarks (PRD Phase 2). Both are idempotent. */
@Injectable()
export class EngagementService {
  private readonly log = new Logger(EngagementService.name);

  constructor(
    @Inject(ENGAGEMENT_REPOSITORY) private readonly engagement: EngagementRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly mq: MqService,
  ) {}

  private async readable(actor: Actor | null, storyId: string): Promise<Story> {
    const story = await this.stories.findById(storyId);
    if (!story || !canReadStory(actor, story)) throw new NotFoundError('story');
    return story;
  }

  async get(actor: Actor | null, storyId: string): Promise<EngagementState> {
    const story = await this.readable(actor, storyId);
    const state = actor ? await this.engagement.state(actor.id, storyId) : null;
    return {
      likesCount: story.likesCount,
      commentsCount: story.commentsCount,
      liked: state?.liked ?? null,
      bookmarked: state?.bookmarked ?? null,
    };
  }

  async like(actor: Actor, storyId: string): Promise<{ liked: boolean; likesCount: number }> {
    const story = await this.readable(actor, storyId);
    if ((await this.engagement.like(actor.id, storyId)) && story.creatorId !== actor.id) {
      if (!this.mq.publish('story.liked', { actorId: actor.id, storyId, creatorId: story.creatorId })) {
        this.log.warn(`story.liked for ${storyId} not sent: broker unavailable`);
      }
    }
    return { liked: true, likesCount: (await this.stories.findById(storyId))!.likesCount };
  }

  async unlike(actor: Actor, storyId: string): Promise<{ liked: boolean; likesCount: number }> {
    await this.readable(actor, storyId);
    await this.engagement.unlike(actor.id, storyId);
    return { liked: false, likesCount: (await this.stories.findById(storyId))!.likesCount };
  }

  async bookmark(actor: Actor, storyId: string): Promise<{ bookmarked: boolean }> {
    await this.readable(actor, storyId);
    await this.engagement.bookmark(actor.id, storyId);
    return { bookmarked: true };
  }

  /** Removing a bookmark works even if the story has since become unreadable. */
  async unbookmark(actor: Actor, storyId: string): Promise<{ bookmarked: boolean }> {
    await this.engagement.unbookmark(actor.id, storyId);
    return { bookmarked: false };
  }
}
