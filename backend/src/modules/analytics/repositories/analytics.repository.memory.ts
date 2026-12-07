import type { NewAnalyticsEvent, StoryStatsRecord } from '../models/analytics.model';
import type { AnalyticsRepository } from './analytics.repository';

export class InMemoryAnalyticsRepository implements AnalyticsRepository {
  readonly events: NewAnalyticsEvent[] = [];
  constructor(private readonly published: Set<string> = new Set()) {}

  async insert(events: NewAnalyticsEvent[]) {
    this.events.push(...events);
  }

  async publishedIds(ids: string[]) {
    return ids.filter((id) => this.published.has(id));
  }

  async storyStats(storyId: string, since: Date): Promise<StoryStatsRecord> {
    const ev = this.events.filter((e) => e.storyId === storyId && e.occurredAt >= since);
    const distinct = (name: string) => new Set(ev.filter((e) => e.event === name).map((e) => e.anonId)).size;
    const byPos = new Map<number, Set<string>>();
    for (const e of ev) {
      if (e.event !== 'segment_view' || e.segmentPosition === null) continue;
      byPos.set(e.segmentPosition, (byPos.get(e.segmentPosition) ?? new Set()).add(e.anonId));
    }
    const byDay = new Map<string, Set<string>>();
    for (const e of ev.filter((x) => x.event === 'story_open')) {
      const d = e.occurredAt.toISOString().slice(0, 10);
      byDay.set(d, (byDay.get(d) ?? new Set()).add(e.anonId));
    }
    return {
      opens: ev.filter((e) => e.event === 'story_open').length,
      readers: distinct('story_open'),
      completions: distinct('story_complete'),
      paywallViews: distinct('paywall_view'),
      unlocks: 0,
      reached: [...byPos].map(([position, s]) => ({ position, readers: s.size })),
      daily: [...byDay].map(([day, s]) => ({ day, readers: s.size })),
    };
  }
}
