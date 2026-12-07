import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lte, or } from 'drizzle-orm';
import { collectionItems, collections, featuredItems, type CollectionRow, type FeaturedItemRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { Collection, CollectionPatch, FeaturedItem, FeaturedKind, NewFeaturedItem } from '../models/discovery.model';
import type { CurationRepository } from './curation.repository';

const toFeatured = (r: FeaturedItemRow): FeaturedItem => ({
  id: r.id,
  kind: r.kind,
  refId: r.refId,
  startsAt: r.startsAt,
  endsAt: r.endsAt,
  sortOrder: r.sortOrder,
  createdAt: r.createdAt,
});

@Injectable()
export class DrizzleCurationRepository implements CurationRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async activeFeatured(kind: FeaturedKind, now: Date, limit: number, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .select()
      .from(featuredItems)
      .where(
        and(
          eq(featuredItems.kind, kind),
          lte(featuredItems.startsAt, now),
          or(isNull(featuredItems.endsAt), gt(featuredItems.endsAt, now)),
        ),
      )
      .orderBy(asc(featuredItems.sortOrder), desc(featuredItems.createdAt))
      .limit(limit);
    return rows.map(toFeatured);
  }

  async allFeatured(tx?: Tx) {
    const rows = await executor(this.db, tx)
      .select()
      .from(featuredItems)
      .orderBy(asc(featuredItems.kind), asc(featuredItems.sortOrder), desc(featuredItems.createdAt));
    return rows.map(toFeatured);
  }

  async findFeatured(id: string, tx?: Tx) {
    const [row] = await executor(this.db, tx).select().from(featuredItems).where(eq(featuredItems.id, id)).limit(1);
    return row ? toFeatured(row) : null;
  }

  async createFeatured(input: NewFeaturedItem, tx?: Tx) {
    const [row] = await executor(this.db, tx).insert(featuredItems).values(input).returning();
    return toFeatured(row!);
  }

  async deleteFeatured(id: string, tx?: Tx) {
    await executor(this.db, tx).delete(featuredItems).where(eq(featuredItems.id, id));
  }

  private async withStories(rows: CollectionRow[], tx?: Tx): Promise<Collection[]> {
    if (!rows.length) return [];
    const items = await executor(this.db, tx)
      .select()
      .from(collectionItems)
      .where(
        inArray(
          collectionItems.collectionId,
          rows.map((r) => r.id),
        ),
      )
      .orderBy(asc(collectionItems.position));
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      published: r.published,
      sortOrder: r.sortOrder,
      updatedAt: r.updatedAt,
      storyIds: items.filter((i) => i.collectionId === r.id).map((i) => i.storyId),
    }));
  }

  async collections(publishedOnly: boolean, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .select()
      .from(collections)
      .where(publishedOnly ? eq(collections.published, true) : undefined)
      .orderBy(asc(collections.sortOrder), desc(collections.createdAt));
    return this.withStories(rows, tx);
  }

  async findCollection(id: string, tx?: Tx) {
    const rows = await executor(this.db, tx).select().from(collections).where(eq(collections.id, id)).limit(1);
    return (await this.withStories(rows, tx))[0] ?? null;
  }

  async createCollection(input: { title: string; description: string }, tx?: Tx) {
    const [row] = await executor(this.db, tx).insert(collections).values(input).returning();
    return (await this.withStories([row!], tx))[0]!;
  }

  async updateCollection(id: string, patch: CollectionPatch, tx?: Tx) {
    await executor(this.db, tx).update(collections).set(patch).where(eq(collections.id, id));
  }

  async setCollectionStories(id: string, storyIds: string[], tx?: Tx) {
    const db = executor(this.db, tx);
    await db.delete(collectionItems).where(eq(collectionItems.collectionId, id));
    if (storyIds.length) {
      await db.insert(collectionItems).values(storyIds.map((storyId, position) => ({ collectionId: id, storyId, position })));
    }
    await db.update(collections).set({ updatedAt: new Date() }).where(eq(collections.id, id));
  }

  async deleteCollection(id: string, tx?: Tx) {
    await executor(this.db, tx).delete(collections).where(eq(collections.id, id));
  }
}
