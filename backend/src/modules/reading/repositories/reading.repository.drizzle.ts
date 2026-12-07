import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { readingHistory } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { HistoryFilter, ProgressWrite, ReadingRecord } from '../models/reading.model';
import type { ReadingRepository } from './reading.repository';

@Injectable()
export class DrizzleReadingRepository implements ReadingRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(userId: string, storyId: string, tx?: Tx): Promise<ReadingRecord | null> {
    const [row] = await executor(this.db, tx)
      .select()
      .from(readingHistory)
      .where(and(eq(readingHistory.userId, userId), eq(readingHistory.storyId, storyId)))
      .limit(1);
    return row ?? null;
  }

  async upsert(w: ProgressWrite, tx?: Tx): Promise<{ record: ReadingRecord; created: boolean }> {
    const finishedAt = w.finished ? w.at : null;
    const [row] = await executor(this.db, tx)
      .insert(readingHistory)
      .values({
        userId: w.userId,
        storyId: w.storyId,
        segmentId: w.segmentId,
        position: w.position,
        completedAt: finishedAt,
        startedAt: w.at,
        lastReadAt: w.at,
      })
      .onConflictDoUpdate({
        target: [readingHistory.userId, readingHistory.storyId],
        set: {
          segmentId: w.segmentId,
          position: w.position,
          lastReadAt: w.at,
          completedAt: sql`coalesce(${readingHistory.completedAt}, ${finishedAt})`,
        },
      })
      // xmax = 0 only on a freshly inserted row (Postgres upsert idiom).
      .returning({ ...getTableColumns(readingHistory), created: sql<boolean>`(xmax = 0)` });
    const { created, ...record } = row!;
    return { record, created };
  }

  async list(f: HistoryFilter, tx?: Tx): Promise<ReadingRecord[]> {
    const conds: SQL[] = [eq(readingHistory.userId, f.userId)];
    if (f.unfinishedOnly) conds.push(isNull(readingHistory.completedAt));
    if (f.after) {
      conds.push(
        or(
          lt(readingHistory.lastReadAt, f.after.lastReadAt),
          and(eq(readingHistory.lastReadAt, f.after.lastReadAt), lt(readingHistory.id, f.after.id)),
        ) as SQL,
      );
    }
    return executor(this.db, tx)
      .select()
      .from(readingHistory)
      .where(and(...conds))
      .orderBy(desc(readingHistory.lastReadAt), desc(readingHistory.id))
      .limit(f.limit);
  }
}
