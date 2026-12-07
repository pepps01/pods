import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, ilike, inArray, isNull, lt, lte, notInArray, or, sql, type SQL } from 'drizzle-orm';
import {
  categories,
  stories,
  storyCategories,
  storySegments,
  storyTags,
  tags,
  userProfiles,
  users,
  type StoryRow,
} from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import { escapeLike } from '../../../platform/db/like';
import type { Tx } from '../../../platform/db/tx';
import type {
  NewStory,
  Page,
  PublishedFilter,
  Story,
  StoryCategoryRef,
  StoryCreator,
  StoryListFilter,
  StoryPatch,
  StoryRef,
  StoryWithCreator,
} from '../models/story.model';
import type { StoriesRepository } from './stories.repository';

@Injectable()
export class DrizzleStoriesRepository implements StoriesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** Loads segment counts, category and tags for a batch of rows in three queries. */
  private async hydrate(rows: StoryRow[], tx?: Tx): Promise<Story[]> {
    if (!rows.length) return [];
    const db = executor(this.db, tx);
    const ids = rows.map((r) => r.id);
    const counts = await db
      .select({ storyId: storySegments.storyId, n: count() })
      .from(storySegments)
      .where(inArray(storySegments.storyId, ids))
      .groupBy(storySegments.storyId);
    const cats = await db
      .select({ storyId: storyCategories.storyId, id: categories.id, name: categories.name, slug: categories.slug })
      .from(storyCategories)
      .innerJoin(categories, eq(categories.id, storyCategories.categoryId))
      .where(inArray(storyCategories.storyId, ids));
    const tagRows = await db
      .select({ storyId: storyTags.storyId, name: tags.name })
      .from(storyTags)
      .innerJoin(tags, eq(tags.id, storyTags.tagId))
      .where(inArray(storyTags.storyId, ids))
      .orderBy(asc(tags.name));

    const countBy = new Map(counts.map((c) => [c.storyId, c.n]));
    const catBy = new Map<string, StoryCategoryRef>(cats.map(({ storyId, ...c }) => [storyId, c]));
    const tagsBy = new Map<string, string[]>();
    for (const t of tagRows) tagsBy.set(t.storyId, [...(tagsBy.get(t.storyId) ?? []), t.name]);

    return rows.map((r) => ({
      id: r.id,
      creatorId: r.creatorId,
      title: r.title,
      slug: r.slug,
      coverColor: r.coverColor,
      coverMediaId: r.coverMediaId,
      status: r.status,
      category: catBy.get(r.id) ?? null,
      tags: tagsBy.get(r.id) ?? [],
      segmentCount: countBy.get(r.id) ?? 0,
      readsCount: r.readsCount,
      likesCount: r.likesCount,
      commentsCount: r.commentsCount,
      access: r.access,
      priceMinor: r.priceMinor,
      currency: r.currency,
      freeSegments: r.freeSegments,
      scheduledAt: r.scheduledAt,
      publishedAt: r.publishedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  private conditions(f: StoryListFilter, withCreator: boolean): SQL[] {
    const conds: SQL[] = [isNull(stories.deletedAt)];
    if (f.creatorId) conds.push(eq(stories.creatorId, f.creatorId));
    if (f.status) conds.push(eq(stories.status, f.status));
    if (f.cursor) conds.push(lt(stories.id, f.cursor));
    if (f.q) {
      const like = `%${escapeLike(f.q)}%`;
      conds.push(
        withCreator ? (or(ilike(stories.title, like), ilike(userProfiles.username, like)) as SQL) : ilike(stories.title, like),
      );
    }
    return conds;
  }

  async findById(id: string, tx?: Tx): Promise<Story | null> {
    const rows = await executor(this.db, tx)
      .select()
      .from(stories)
      .where(and(eq(stories.id, id), isNull(stories.deletedAt)))
      .limit(1);
    return (await this.hydrate(rows, tx))[0] ?? null;
  }

  async list(f: StoryListFilter, tx?: Tx): Promise<Page<Story>> {
    const rows = await executor(this.db, tx)
      .select()
      .from(stories)
      .where(and(...this.conditions(f, false)))
      .orderBy(desc(stories.id))
      .limit(f.limit + 1);
    const items = await this.hydrate(rows.slice(0, f.limit), tx);
    return { items, nextCursor: rows.length > f.limit ? items[items.length - 1]!.id : null };
  }

  async listWithCreators(f: StoryListFilter, tx?: Tx): Promise<Page<StoryWithCreator>> {
    const rows = await executor(this.db, tx)
      .select({ s: stories, p: this.creatorCols })
      .from(stories)
      .innerJoin(userProfiles, eq(userProfiles.userId, stories.creatorId))
      .where(and(...this.conditions(f, true)))
      .orderBy(desc(stories.id))
      .limit(f.limit + 1);
    const items = await this.attachCreators(rows.slice(0, f.limit), tx);
    return { items, nextCursor: rows.length > f.limit ? items[items.length - 1]!.id : null };
  }

  private readonly creatorCols = {
    userId: userProfiles.userId,
    username: userProfiles.username,
    displayName: userProfiles.displayName,
  };

  private async attachCreators(
    rows: { s: StoryRow; p: { userId: string; username: string; displayName: string } }[],
    tx?: Tx,
  ): Promise<StoryWithCreator[]> {
    const hydrated = await this.hydrate(rows.map((r) => r.s), tx);
    const creators = new Map<string, StoryCreator>(
      rows.map((r) => [r.p.userId, { id: r.p.userId, username: r.p.username, displayName: r.p.displayName }]),
    );
    return hydrated.map((s) => ({ ...s, creator: creators.get(s.creatorId)! }));
  }

  async findWithCreator(ref: StoryRef, tx?: Tx): Promise<StoryWithCreator | null> {
    const rows = await executor(this.db, tx)
      .select({ s: stories, p: this.creatorCols })
      .from(stories)
      .innerJoin(userProfiles, eq(userProfiles.userId, stories.creatorId))
      .where(and('id' in ref ? eq(stories.id, ref.id) : eq(stories.slug, ref.slug), isNull(stories.deletedAt)))
      .limit(1);
    return (await this.attachCreators(rows, tx))[0] ?? null;
  }

  async findManyWithCreators(ids: string[], tx?: Tx): Promise<StoryWithCreator[]> {
    if (!ids.length) return [];
    const rows = await executor(this.db, tx)
      .select({ s: stories, p: this.creatorCols })
      .from(stories)
      .innerJoin(userProfiles, eq(userProfiles.userId, stories.creatorId))
      .where(and(inArray(stories.id, ids), isNull(stories.deletedAt)));
    const byId = new Map((await this.attachCreators(rows, tx)).map((s) => [s.id, s]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  async listPublished(f: PublishedFilter, tx?: Tx): Promise<StoryWithCreator[]> {
    const conds: SQL[] = [eq(stories.status, 'published'), isNull(stories.deletedAt), eq(users.status, 'active'), isNull(users.deletedAt)];
    if (f.creatorId) conds.push(eq(stories.creatorId, f.creatorId));
    if (f.excludeIds?.length) conds.push(notInArray(stories.id, f.excludeIds));
    if (f.after) {
      conds.push(
        or(
          lt(stories.publishedAt, f.after.publishedAt),
          and(eq(stories.publishedAt, f.after.publishedAt), lt(stories.id, f.after.id)),
        ) as SQL,
      );
    }
    const rows = await executor(this.db, tx)
      .select({ s: stories, p: this.creatorCols })
      .from(stories)
      .innerJoin(users, eq(users.id, stories.creatorId))
      .innerJoin(userProfiles, eq(userProfiles.userId, stories.creatorId))
      .where(and(...conds))
      .orderBy(desc(stories.publishedAt), desc(stories.id))
      .limit(f.limit);
    return this.attachCreators(rows, tx);
  }

  async create(input: NewStory, tx?: Tx): Promise<Story> {
    const [row] = await executor(this.db, tx).insert(stories).values(input).returning();
    return (await this.hydrate([row!], tx))[0]!;
  }

  async update(id: string, patch: StoryPatch, tx?: Tx): Promise<Story> {
    const [row] = await executor(this.db, tx).update(stories).set(patch).where(eq(stories.id, id)).returning();
    if (!row) throw new Error(`story ${id} vanished during update`);
    return (await this.hydrate([row], tx))[0]!;
  }

  async touch(id: string, tx?: Tx): Promise<void> {
    await executor(this.db, tx)
      .update(stories)
      .set({ updatedAt: new Date(), search: sql`pods_story_search(${stories.id})` })
      .where(eq(stories.id, id));
  }

  async incrementReads(id: string, tx?: Tx): Promise<void> {
    await executor(this.db, tx)
      .update(stories)
      .set({ readsCount: sql`${stories.readsCount} + 1` })
      .where(eq(stories.id, id));
  }

  async setCategory(storyId: string, categoryId: string | null, tx?: Tx): Promise<void> {
    const db = executor(this.db, tx);
    await db.delete(storyCategories).where(eq(storyCategories.storyId, storyId));
    if (categoryId) await db.insert(storyCategories).values({ storyId, categoryId });
  }

  async setTags(storyId: string, names: string[], tx?: Tx): Promise<void> {
    const db = executor(this.db, tx);
    await db.delete(storyTags).where(eq(storyTags.storyId, storyId));
    if (!names.length) return;
    await db
      .insert(tags)
      .values(names.map((name) => ({ name })))
      .onConflictDoNothing({ target: tags.name });
    const rows = await db.select({ id: tags.id }).from(tags).where(inArray(tags.name, names));
    await db.insert(storyTags).values(rows.map((t) => ({ storyId, tagId: t.id })));
  }

  async softDelete(id: string, tx?: Tx): Promise<void> {
    await executor(this.db, tx).update(stories).set({ deletedAt: new Date() }).where(eq(stories.id, id));
  }

  async findDueScheduled(now: Date, limit: number, tx?: Tx): Promise<string[]> {
    const rows = await executor(this.db, tx)
      .select({ id: stories.id })
      .from(stories)
      .where(and(eq(stories.status, 'scheduled'), lte(stories.scheduledAt, now), isNull(stories.deletedAt)))
      .orderBy(asc(stories.scheduledAt))
      .limit(limit);
    return rows.map((r) => r.id);
  }
}
