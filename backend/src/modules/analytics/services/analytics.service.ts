import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError } from '../../../platform/http/app-error';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import type { Story } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { type AnalyticsEventName, eventTime, fillDays, reachedBySegment } from '../models/analytics.model';
import { ANALYTICS_REPOSITORY, type AnalyticsRepository } from '../repositories/analytics.repository';

export const STATS_DAYS = 30;

export interface IncomingEvent {
  event: AnalyticsEventName;
  storyId: string;
  segmentPosition?: number;
  at?: string;
}

export interface StoryStatsResult {
  story: Story;
  opens: number;
  readers: number;
  completions: number;
  paywallViews: number;
  unlocks: number;
  reached: number[];
  daily: { day: string; readers: number }[];
}

/** Reader events (where people stop reading) and per-story stats for writers (M9). */
@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(ANALYTICS_REPOSITORY) private readonly analytics: AnalyticsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly limiter: RateLimiter,
  ) {}

  /** Best effort: events for unknown or unpublished stories are dropped silently. */
  async ingest(actor: Actor | null, anonId: string, events: IncomingEvent[], ip: string, now = new Date()): Promise<number> {
    await this.limiter.consume(`analytics:ip:${ip}`, 600, 60);
    await this.limiter.consume(`analytics:anon:${anonId}`, 120, 60);
    const ids = [...new Set(events.map((e) => e.storyId))].slice(0, 10);
    const live = new Set(await this.analytics.publishedIds(ids));
    const rows = events
      .filter((e) => live.has(e.storyId))
      .map((e) => ({
        userId: actor?.id ?? null,
        anonId,
        event: e.event,
        storyId: e.storyId,
        segmentPosition: e.event === 'segment_view' ? (e.segmentPosition ?? null) : null,
        occurredAt: eventTime(e.at ? new Date(e.at) : null, now),
      }));
    await this.analytics.insert(rows);
    return rows.length;
  }

  /** The writer's own stories only (admins may look at any). */
  async storyStats(actor: Actor, storyId: string, now = new Date()): Promise<StoryStatsResult> {
    const story = await this.stories.findById(storyId);
    if (!story || (story.creatorId !== actor.id && actor.role !== 'admin')) throw new NotFoundError('story');
    const since = new Date(now.getTime() - STATS_DAYS * 86_400_000);
    const s = await this.analytics.storyStats(storyId, since);
    return {
      story,
      opens: s.opens,
      readers: s.readers,
      completions: s.completions,
      paywallViews: s.paywallViews,
      unlocks: s.unlocks,
      reached: reachedBySegment(s.reached, story.segmentCount),
      daily: fillDays(s.daily, STATS_DAYS, now),
    };
  }
}
