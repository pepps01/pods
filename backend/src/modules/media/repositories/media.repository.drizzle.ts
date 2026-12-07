import { Inject, Injectable } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import { media } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { Media, NewMedia } from '../models/media.model';
import type { MediaRepository } from './media.repository';

const toModel = (r: typeof media.$inferSelect): Media => ({
  id: r.id,
  ownerId: r.ownerId,
  kind: r.kind,
  key: r.key,
  mime: r.mime,
  bytes: r.bytes,
  status: r.status,
  createdAt: r.createdAt,
});

@Injectable()
export class DrizzleMediaRepository implements MediaRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(input: NewMedia, tx?: Tx) {
    const [row] = await executor(this.db, tx).insert(media).values(input).returning();
    return toModel(row!);
  }

  async findById(id: string, tx?: Tx) {
    const [row] = await executor(this.db, tx).select().from(media).where(eq(media.id, id));
    return row ? toModel(row) : null;
  }

  async findMany(ids: string[], tx?: Tx) {
    if (!ids.length) return [];
    const rows = await executor(this.db, tx).select().from(media).where(inArray(media.id, ids));
    return rows.map(toModel);
  }

  async markReady(id: string, tx?: Tx) {
    await executor(this.db, tx).update(media).set({ status: 'ready' }).where(eq(media.id, id));
  }
}
