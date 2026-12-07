import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, gt, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { comments, follows, notifications, stories, userProfiles } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { NewNotification, NotificationRecord } from '../models/social.model';
import type { NotificationsRepository } from './notifications.repository';

const values = (n: NewNotification) => ({
  userId: n.userId,
  type: n.type,
  actorId: n.actorId,
  storyId: n.storyId,
  commentId: n.commentId,
  data:
    n.reason || n.amountMinor || n.message
      ? { ...(n.reason && { reason: n.reason }), ...(n.amountMinor && { amountMinor: n.amountMinor }), ...(n.message && { message: n.message }) }
      : null,
});

@Injectable()
export class DrizzleNotificationsRepository implements NotificationsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(n: NewNotification, tx?: Tx) {
    await executor(this.db, tx).insert(notifications).values(values(n));
  }

  async createOnce(n: NewNotification, withinHours: number, tx?: Tx) {
    const db = executor(this.db, tx);
    const since = new Date(Date.now() - withinHours * 3_600_000);
    const [dup] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, n.userId),
          eq(notifications.type, n.type),
          n.actorId ? eq(notifications.actorId, n.actorId) : isNull(notifications.actorId),
          n.storyId ? eq(notifications.storyId, n.storyId) : isNull(notifications.storyId),
          gt(notifications.createdAt, since),
        ),
      )
      .limit(1);
    if (dup) return false;
    await this.create(n, tx);
    return true;
  }

  async fanOutToFollowers(creatorId: string, storyId: string, tx?: Tx) {
    const res = await executor(this.db, tx).execute(sql`
      insert into ${notifications} (id, user_id, type, actor_id, story_id)
      select gen_random_uuid(), f.follower_id, 'story.published', ${creatorId}, ${storyId}
      from ${follows} f
      where f.creator_id = ${creatorId}
        and not exists (
          select 1 from ${notifications} n
          where n.user_id = f.follower_id and n.type = 'story.published' and n.story_id = ${storyId}
        )`);
    return res.rowCount ?? 0;
  }

  async list(userId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx): Promise<NotificationRecord[]> {
    const conds: SQL[] = [eq(notifications.userId, userId)];
    if (after) {
      conds.push(
        or(lt(notifications.createdAt, after.at), and(eq(notifications.createdAt, after.at), lt(notifications.id, after.id))) as SQL,
      );
    }
    const rows = await executor(this.db, tx)
      .select({
        n: notifications,
        actor: { id: userProfiles.userId, username: userProfiles.username, displayName: userProfiles.displayName },
        story: { id: stories.id, slug: stories.slug, title: stories.title, coverColor: stories.coverColor },
        comment: { id: comments.id, body: comments.body, deletedAt: comments.deletedAt },
      })
      .from(notifications)
      .leftJoin(userProfiles, eq(userProfiles.userId, notifications.actorId))
      .leftJoin(stories, eq(stories.id, notifications.storyId))
      .leftJoin(comments, eq(comments.id, notifications.commentId))
      .where(and(...conds))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit);
    return rows.map(({ n, actor, story, comment }) => ({
      id: n.id,
      type: n.type,
      actor: actor?.id ? actor : null,
      story: story?.id ? story : null,
      comment: comment?.id && !comment.deletedAt ? { id: comment.id, body: comment.body } : null,
      reason: n.data?.reason ?? null,
      amountMinor: n.data?.amountMinor ?? null,
      message: n.data?.message ?? null,
      readAt: n.readAt,
      createdAt: n.createdAt,
    }));
  }

  async unreadCount(userId: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return row?.n ?? 0;
  }

  async markRead(userId: string, ids: string[] | undefined, tx?: Tx) {
    if (ids && !ids.length) return;
    await executor(this.db, tx)
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ids ? inArray(notifications.id, ids) : undefined));
  }
}
