import type { Tx } from '../../../platform/db/tx';
import type { NewNotification, NotificationRecord } from '../models/social.model';

export const NOTIFICATIONS_REPOSITORY = Symbol('NotificationsRepository');

export interface NotificationsRepository {
  create(n: NewNotification, tx?: Tx): Promise<void>;
  /**
   * Same as create, unless an identical notification (type, actor, story) arrived in the
   * last `withinHours` — so like/unlike/like does not ping the writer three times.
   */
  createOnce(n: NewNotification, withinHours: number, tx?: Tx): Promise<boolean>;
  /** One `story.published` notification per follower of the writer. Returns how many. */
  fanOutToFollowers(creatorId: string, storyId: string, tx?: Tx): Promise<number>;
  list(userId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx): Promise<NotificationRecord[]>;
  unreadCount(userId: string, tx?: Tx): Promise<number>;
  /** Marks the given ones (or all, if `ids` is undefined) read. */
  markRead(userId: string, ids: string[] | undefined, tx?: Tx): Promise<void>;
}
