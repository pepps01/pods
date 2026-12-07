import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, lt, or, sql, type SQL } from 'drizzle-orm';
import { bookmarks, likes, stories } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { Saved } from '../models/social.model';
import type { EngagementRepository } from './engagement.repository';

@Injectable()
export class DrizzleEngagementRepository implements EngagementRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async like(userId: string, storyId: string, tx?: Tx) {
    const db = executor(this.db, tx);
    const rows = await db.insert(likes).values({ userId, storyId }).onConflictDoNothing().returning({ s: likes.storyId });
    if (rows.length) await db.update(stories).set({ likesCount: sql`${stories.likesCount} + 1` }).where(eq(stories.id, storyId));
    return rows.length > 0;
  }

  async unlike(userId: string, storyId: string, tx?: Tx) {
    const db = executor(this.db, tx);
    const rows = await db
      .delete(likes)
      .where(and(eq(likes.userId, userId), eq(likes.storyId, storyId)))
      .returning({ s: likes.storyId });
    if (rows.length) {
      await db.update(stories).set({ likesCount: sql`greatest(${stories.likesCount} - 1, 0)` }).where(eq(stories.id, storyId));
    }
    return rows.length > 0;
  }

  async bookmark(userId: string, storyId: string, tx?: Tx) {
    await executor(this.db, tx).insert(bookmarks).values({ userId, storyId }).onConflictDoNothing();
  }

  async unbookmark(userId: string, storyId: string, tx?: Tx) {
    await executor(this.db, tx).delete(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.storyId, storyId)));
  }

  async state(userId: string, storyId: string, tx?: Tx) {
    const db = executor(this.db, tx);
    const [l] = await db.select({ s: likes.storyId }).from(likes).where(and(eq(likes.userId, userId), eq(likes.storyId, storyId))).limit(1);
    const [b] = await db
      .select({ s: bookmarks.storyId })
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.storyId, storyId)))
      .limit(1);
    return { liked: !!l, bookmarked: !!b };
  }

  async saved(userId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx): Promise<Saved[]> {
    const conds: SQL[] = [eq(bookmarks.userId, userId)];
    if (after) {
      conds.push(
        or(lt(bookmarks.createdAt, after.at), and(eq(bookmarks.createdAt, after.at), lt(bookmarks.storyId, after.id))) as SQL,
      );
    }
    return executor(this.db, tx)
      .select({ storyId: bookmarks.storyId, createdAt: bookmarks.createdAt })
      .from(bookmarks)
      .where(and(...conds))
      .orderBy(desc(bookmarks.createdAt), desc(bookmarks.storyId))
      .limit(limit);
  }
}
