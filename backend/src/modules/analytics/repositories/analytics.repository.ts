import type { Tx } from '../../../platform/db/tx';
import type { NewAnalyticsEvent, StoryStatsRecord } from '../models/analytics.model';

export const ANALYTICS_REPOSITORY = Symbol('AnalyticsRepository');

export interface AnalyticsRepository {
  insert(events: NewAnalyticsEvent[], tx?: Tx): Promise<void>;
  /** Of the given ids, those that are published stories. */
  publishedIds(ids: string[], tx?: Tx): Promise<string[]>;
  storyStats(storyId: string, since: Date, tx?: Tx): Promise<StoryStatsRecord>;
}
