import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../../platform/http/app-error';
import { actor, noLimits } from '../../__tests__/fakes';
import type { StoriesRepository } from '../../stories/repositories/stories.repository';
import { eventTime, fillDays, reachedBySegment } from '../models/analytics.model';
import { InMemoryAnalyticsRepository } from '../repositories/analytics.repository.memory';
import { AnalyticsService } from '../services/analytics.service';

const STORY = '0193a1b2-0000-7000-8000-0000000000a1';
const DRAFT = '0193a1b2-0000-7000-8000-0000000000a2';
const WRITER = '0193a1b2-0000-7000-8000-00000000000a';

const stories = {
  findById: async (id: string) =>
    id === STORY ? { id, creatorId: WRITER, segmentCount: 4, likesCount: 2, commentsCount: 1, readsCount: 9 } : null,
} as unknown as StoriesRepository;

describe('analytics', () => {
  it('trusts client clocks only within a day', () => {
    const now = new Date('2026-12-07T12:00:00Z');
    expect(eventTime(new Date('2026-12-07T11:00:00Z'), now)).toEqual(new Date('2026-12-07T11:00:00Z'));
    expect(eventTime(new Date('2026-11-01T00:00:00Z'), now)).toBe(now);
    expect(eventTime(null, now)).toBe(now);
  });

  it('fills gaps in drop-off and daily series', () => {
    expect(reachedBySegment([{ position: 0, readers: 5 }, { position: 2, readers: 2 }, { position: 9, readers: 1 }], 4)).toEqual([5, 0, 2, 0]);
    const days = fillDays([{ day: '2026-12-06', readers: 3 }], 3, new Date('2026-12-07T10:00:00Z'));
    expect(days).toEqual([
      { day: '2026-12-05', readers: 0 },
      { day: '2026-12-06', readers: 3 },
      { day: '2026-12-07', readers: 0 },
    ]);
  });

  it('keeps events for published stories only and counts distinct readers', async () => {
    const repo = new InMemoryAnalyticsRepository(new Set([STORY]));
    const svc = new AnalyticsService(repo, stories, noLimits);
    const accepted = await svc.ingest(null, 'anon-aaaa', [
      { event: 'story_open', storyId: STORY },
      { event: 'segment_view', storyId: STORY, segmentPosition: 0 },
      { event: 'segment_view', storyId: STORY, segmentPosition: 1 },
      { event: 'story_open', storyId: DRAFT },
    ], '1.1.1.1');
    expect(accepted).toBe(3);
    await svc.ingest(actor(WRITER, 'reader'), 'anon-bbbb', [
      { event: 'story_open', storyId: STORY },
      { event: 'story_open', storyId: STORY },
      { event: 'segment_view', storyId: STORY, segmentPosition: 0 },
      { event: 'story_complete', storyId: STORY },
    ], '1.1.1.1');
    const stats = await svc.storyStats(actor(WRITER, 'creator'), STORY);
    expect(stats).toMatchObject({ opens: 3, readers: 2, completions: 1, reached: [2, 1, 0, 0] });
    expect(stats.daily).toHaveLength(30);
    await expect(svc.storyStats(actor('0193a1b2-0000-7000-8000-0000000000ff', 'creator'), STORY)).rejects.toBeInstanceOf(NotFoundError);
  });
});
