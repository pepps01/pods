import type { Tx } from '../../../platform/db/tx';

export const FOLLOWS_REPOSITORY = Symbol('FollowsRepository');

export interface FollowsRepository {
  /** True if a new follow was created (false if it already existed). */
  follow(followerId: string, creatorId: string, tx?: Tx): Promise<boolean>;
  /** True if a follow was removed. */
  unfollow(followerId: string, creatorId: string, tx?: Tx): Promise<boolean>;
  isFollowing(followerId: string, creatorId: string, tx?: Tx): Promise<boolean>;
  followerCount(creatorId: string, tx?: Tx): Promise<number>;
}
