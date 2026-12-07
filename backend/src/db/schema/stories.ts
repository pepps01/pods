import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { id, softDelete, timestamps } from './_columns';
import { categories } from './categories';
import { users } from './identity';

/** Postgres full-text vector; kept up to date by the stories repository (refreshSearch). */
const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' });

export const storyStatusEnum = pgEnum('story_status', ['draft', 'scheduled', 'published', 'hidden']);
/** `preview` = the first free_segments are free, the rest unlock with one purchase. */
export const storyAccessEnum = pgEnum('story_access', ['free', 'paid', 'preview']);

/** Series arrive in a later milestone and add their columns then. */
export const stories = pgTable(
  'stories',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default(''),
    /** Set on first publish and kept afterwards, so shared links never break. */
    slug: text('slug'),
    coverColor: text('cover_color').notNull().default('#1F3A5F'),
    coverMediaId: uuid('cover_media_id'),
    status: storyStatusEnum('status').notNull().default('draft'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    /** Distinct readers who opened the story (first saved position). */
    readsCount: integer('reads_count').notNull().default(0),
    likesCount: integer('likes_count').notNull().default(0),
    /** Comments and replies that are not removed. */
    commentsCount: integer('comments_count').notNull().default(0),
    access: storyAccessEnum('access').notNull().default('free'),
    /** Kobo. Null for free stories. */
    priceMinor: bigint('price_minor', { mode: 'bigint' }),
    currency: char('currency', { length: 3 }).notNull().default('NGN'),
    /** Segments before the paywall (preview stories only). */
    freeSegments: integer('free_segments').notNull().default(0),
    /** Title (A), tags and category (B), opening text (C). */
    search: tsvector('search'),
    ...timestamps,
    ...softDelete,
  },
  (t) => [
    uniqueIndex('stories_slug_uq').on(t.slug),
    index('stories_creator_idx').on(t.creatorId, t.id.desc()),
    index('stories_creator_published_idx').on(t.creatorId, t.publishedAt.desc()),
    index('stories_status_published_idx').on(t.status, t.publishedAt.desc()),
    // The worker's "due to publish" scan.
    index('stories_search_idx').using('gin', t.search),
    index('stories_scheduled_idx').on(t.scheduledAt).where(sql`${t.status} = 'scheduled'`),
    check(
      'stories_pricing_ck',
      sql`(${t.access} = 'free' and ${t.priceMinor} is null) or (${t.access} <> 'free' and ${t.priceMinor} > 0)`,
    ),
  ],
);

export const storySegments = pgTable(
  'story_segments',
  {
    id: id(),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    body: text('body').notNull(),
    linkUrl: text('link_url'),
    mediaId: uuid('media_id'),
    charCount: integer('char_count').notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('story_segments_story_position_uq').on(t.storyId, t.position),
    check('story_segments_char_count_ck', sql`${t.charCount} between 1 and 1200`),
  ],
);

export const tags = pgTable(
  'tags',
  {
    id: id(),
    /** Stored lower-cased. */
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('tags_name_uq').on(t.name)],
);

export const storyCategories = pgTable(
  'story_categories',
  {
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.categoryId] }), index('story_categories_category_idx').on(t.categoryId)],
);

export const storyTags = pgTable(
  'story_tags',
  {
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    tagId: uuid('tag_id')
      .notNull()
      .references(() => tags.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.storyId, t.tagId] }), index('story_tags_tag_idx').on(t.tagId)],
);

export type StoryRow = typeof stories.$inferSelect;
export type StorySegmentRow = typeof storySegments.$inferSelect;
