import type { Tx } from '../../../platform/db/tx';
import type { Saved } from '../models/social.model';

export const ENGAGEMENT_REPOSITORY = Symbol('EngagementRepository');

/** Likes and bookmarks. Like changes keep stories.likes_count in step. */
export interface EngagementRepository {
  /** True if the like is new. */
  like(userId: string, storyId: string, tx?: Tx): Promise<boolean>;
  unlike(userId: string, storyId: string, tx?: Tx): Promise<boolean>;
  bookmark(userId: string, storyId: string, tx?: Tx): Promise<void>;
  unbookmark(userId: string, storyId: string, tx?: Tx): Promise<void>;
  state(userId: string, storyId: string, tx?: Tx): Promise<{ liked: boolean; bookmarked: boolean }>;
  /** Newest saves first. */
  saved(userId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx): Promise<Saved[]>;
}
