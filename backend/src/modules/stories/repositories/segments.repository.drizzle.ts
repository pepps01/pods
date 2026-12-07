import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, notInArray, sql } from 'drizzle-orm';
import { storySegments, type StorySegmentRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { Segment, SegmentDraft } from '../models/segment.model';
import type { SegmentsRepository } from './segments.repository';

const toModel = (r: StorySegmentRow): Segment => ({
  id: r.id,
  storyId: r.storyId,
  position: r.position,
  body: r.body,
  linkUrl: r.linkUrl,
  mediaId: r.mediaId,
  charCount: r.charCount,
});

@Injectable()
export class DrizzleSegmentsRepository implements SegmentsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async listByStory(storyId: string, tx?: Tx): Promise<Segment[]> {
    const rows = await executor(this.db, tx)
      .select()
      .from(storySegments)
      .where(eq(storySegments.storyId, storyId))
      .orderBy(asc(storySegments.position));
    return rows.map(toModel);
  }

  async replaceAll(storyId: string, drafts: SegmentDraft[], tx?: Tx): Promise<Segment[]> {
    const db = executor(this.db, tx);
    const keep = drafts.flatMap((d) => (d.id ? [d.id] : []));

    await db
      .delete(storySegments)
      .where(
        keep.length
          ? and(eq(storySegments.storyId, storyId), notInArray(storySegments.id, keep))
          : eq(storySegments.storyId, storyId),
      );
    // Park the kept rows on negative positions so renumbering never collides with
    // unique(story_id, position) part-way through.
    if (keep.length) {
      await db
        .update(storySegments)
        .set({ position: sql`-1 - ${storySegments.position}` })
        .where(eq(storySegments.storyId, storyId));
    }

    const inserts: (typeof storySegments.$inferInsert)[] = [];
    for (const [position, d] of drafts.entries()) {
      const values = { position, body: d.body, linkUrl: d.linkUrl ?? null, mediaId: d.mediaId ?? null, charCount: d.body.length };
      if (d.id) {
        await db
          .update(storySegments)
          .set(values)
          .where(and(eq(storySegments.id, d.id), eq(storySegments.storyId, storyId)));
      } else {
        inserts.push({ storyId, ...values });
      }
    }
    if (inserts.length) await db.insert(storySegments).values(inserts);
    return this.listByStory(storyId, tx);
  }
}
