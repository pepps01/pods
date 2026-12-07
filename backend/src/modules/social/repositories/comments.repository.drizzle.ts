import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { comments, stories, userProfiles, type CommentRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { CommentRecord, NewComment } from '../models/social.model';
import type { CommentsRepository } from './comments.repository';

type Joined = { c: CommentRow; p: { userId: string; username: string; displayName: string } | null };

const toRecord = ({ c, p }: Joined): CommentRecord => ({
  id: c.id,
  storyId: c.storyId,
  userId: c.userId,
  parentId: c.parentId,
  body: c.body,
  createdAt: c.createdAt,
  deletedAt: c.deletedAt,
  author: p ? { id: p.userId, username: p.username, displayName: p.displayName } : null,
});

@Injectable()
export class DrizzleCommentsRepository implements CommentsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private select(tx?: Tx) {
    return executor(this.db, tx)
      .select({ c: comments, p: { userId: userProfiles.userId, username: userProfiles.username, displayName: userProfiles.displayName } })
      .from(comments)
      .leftJoin(userProfiles, eq(userProfiles.userId, comments.userId));
  }

  async create(input: NewComment, tx?: Tx): Promise<CommentRecord> {
    const db = executor(this.db, tx);
    const [row] = await db.insert(comments).values(input).returning({ id: comments.id });
    await db.update(stories).set({ commentsCount: sql`${stories.commentsCount} + 1` }).where(eq(stories.id, input.storyId));
    return (await this.findById(row!.id, tx))!;
  }

  async findById(id: string, tx?: Tx): Promise<CommentRecord | null> {
    const [row] = await this.select(tx).where(eq(comments.id, id)).limit(1);
    return row ? toRecord(row) : null;
  }

  async listTopLevel(storyId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx) {
    const conds: SQL[] = [eq(comments.storyId, storyId), isNull(comments.parentId)];
    if (after) {
      conds.push(or(lt(comments.createdAt, after.at), and(eq(comments.createdAt, after.at), lt(comments.id, after.id))) as SQL);
    }
    const rows = await this.select(tx)
      .where(and(...conds))
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(limit);
    return rows.map(toRecord);
  }

  async replies(parentIds: string[], tx?: Tx) {
    if (!parentIds.length) return [];
    const rows = await this.select(tx)
      .where(inArray(comments.parentId, parentIds))
      .orderBy(asc(comments.createdAt), asc(comments.id));
    return rows.map(toRecord);
  }

  async remove(id: string, by: string, tx?: Tx) {
    const db = executor(this.db, tx);
    const rows = await db
      .update(comments)
      .set({ deletedAt: new Date(), deletedBy: by })
      .where(and(eq(comments.id, id), isNull(comments.deletedAt)))
      .returning({ storyId: comments.storyId });
    if (!rows.length) return false;
    await db
      .update(stories)
      .set({ commentsCount: sql`greatest(${stories.commentsCount} - 1, 0)` })
      .where(eq(stories.id, rows[0]!.storyId));
    return true;
  }
}
