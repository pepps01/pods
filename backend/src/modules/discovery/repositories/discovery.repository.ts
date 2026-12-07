import type { Tx } from '../../../platform/db/tx';
import type {
  CreatorSummary,
  IdPage,
  KeysetPage,
  ProfileRecord,
  RecentFollowedStory,
  TagCount,
} from '../models/discovery.model';

export const DISCOVERY_REPOSITORY = Symbol('DiscoveryRepository');

/**
 * Read-side queries for discovery. Story lists return ids (in order); the caller hydrates
 * them through the stories repository. Every list only includes published stories by
 * active, non-deleted writers.
 */
export interface DiscoveryRepository {
  /** Active users only. */
  findProfile(by: { username: string } | { id: string }, tx?: Tx): Promise<ProfileRecord | null>;
  /** In the order of `ids`. */
  creators(ids: string[], tx?: Tx): Promise<CreatorSummary[]>;

  followingStories(userId: string, page: KeysetPage, tx?: Tx): Promise<IdPage>;
  creatorStories(creatorId: string, page: KeysetPage, tx?: Tx): Promise<IdPage>;
  /** Null when the category does not exist. */
  categoryStories(slug: string, page: KeysetPage, tx?: Tx): Promise<IdPage | null>;
  /** Recent reads first; stories without reads fall back to newest. */
  trendingStories(offset: number, limit: number, tx?: Tx): Promise<string[]>;
  /** Unread stories ranked by the reader's categories, followed writers and trending. */
  forYouStories(userId: string, offset: number, limit: number, tx?: Tx): Promise<string[]>;

  /** `tsquery` is already sanitised (prefix terms joined with &). */
  searchStories(tsquery: string, offset: number, limit: number, tx?: Tx): Promise<string[]>;
  /** Writers (creators, or anyone with a published story) whose name matches. */
  searchCreators(text: string, offset: number, limit: number, tx?: Tx): Promise<CreatorSummary[]>;
  searchTags(prefix: string, limit: number, tx?: Tx): Promise<TagCount[]>;

  recentFromFollowed(userId: string, since: Date, tx?: Tx): Promise<RecentFollowedStory[]>;
  /** Rebuilds trending_scores from the last week's reads. Returns how many stories scored. */
  recomputeTrending(now: Date, tx?: Tx): Promise<number>;
}
