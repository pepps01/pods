import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { analyticsEvents, stories } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { NewAnalyticsEvent, StoryStatsRecord } from '../models/analytics.model';
import type { AnalyticsRepository } from './analytics.repository';

/** Readers are distinct anonymous ids (signed-in readers keep one id per device). */
@Injectable()
export class DrizzleAnalyticsRepository implements AnalyticsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(events: NewAnalyticsEvent[], tx?: Tx) {
    if (events.length) await executor(this.db, tx).insert(analyticsEvents).values(events);
  }

  async publishedIds(ids: string[], tx?: Tx) {
    if (!ids.length) return [];
    const rows = await executor(this.db, tx)
      .select({ id: stories.id })
      .from(stories)
      .where(and(inArray(stories.id, ids), eq(stories.status, 'published'), isNull(stories.deletedAt)));
    return rows.map((r) => r.id);
  }

  async storyStats(storyId: string, since: Date, tx?: Tx): Promise<StoryStatsRecord> {
    const db = executor(this.db, tx);
    const rows = async <T>(q: ReturnType<typeof sql>) => (await db.execute(q)).rows as T[];
    const window = sql`story_id = ${storyId} and occurred_at >= ${since}`;
    const [totals] = await rows<Record<string, string | number>>(sql`
      select count(*) filter (where event = 'story_open')::int as opens,
             count(distinct anon_id) filter (where event = 'story_open')::int as readers,
             count(distinct anon_id) filter (where event = 'story_complete')::int as completions,
             count(distinct anon_id) filter (where event = 'paywall_view')::int as "paywallViews"
      from analytics_events where ${window}`);
    const [unlocks] = await rows<{ n: number }>(sql`
      select count(*)::int as n from purchases where story_id = ${storyId} and created_at >= ${since} and refunded_at is null`);
    const reached = await rows<{ position: number; readers: number }>(sql`
      select segment_position as position, count(distinct anon_id)::int as readers
      from analytics_events where ${window} and event = 'segment_view' and segment_position is not null
      group by segment_position`);
    const daily = await rows<{ day: string; readers: number }>(sql`
      select to_char(date_trunc('day', occurred_at at time zone 'UTC'), 'YYYY-MM-DD') as day, count(distinct anon_id)::int as readers
      from analytics_events where ${window} and event = 'story_open' group by 1 order by 1`);
    return {
      opens: Number(totals?.opens ?? 0),
      readers: Number(totals?.readers ?? 0),
      completions: Number(totals?.completions ?? 0),
      paywallViews: Number(totals?.paywallViews ?? 0),
      unlocks: Number(unlocks?.n ?? 0),
      reached: reached.map((r) => ({ position: Number(r.position), readers: Number(r.readers) })),
      daily: daily.map((d) => ({ day: d.day, readers: Number(d.readers) })),
    };
  }
}
