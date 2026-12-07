import { boolean, doublePrecision, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_columns';
import { users } from './identity';
import { stories } from './stories';

export const follows = pgTable(
  'follows',
  {
    followerId: uuid('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.creatorId] }), index('follows_creator_idx').on(t.creatorId)],
);

/** Rebuilt by the worker's trending job; one row per story with recent reads. */
export const trendingScores = pgTable('trending_scores', {
  storyId: uuid('story_id')
    .primaryKey()
    .references(() => stories.id, { onDelete: 'cascade' }),
  score: doublePrecision('score').notNull(),
  computedAt: timestamp('computed_at', { withTimezone: true }).notNull(),
});

export const featuredKindEnum = pgEnum('featured_kind', ['story', 'creator']);

/** Admin-picked stories and writers for Explore, optionally limited to a time window. */
export const featuredItems = pgTable(
  'featured_items',
  {
    id: id(),
    kind: featuredKindEnum('kind').notNull(),
    refId: uuid('ref_id').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    ...timestamps,
  },
  (t) => [index('featured_items_kind_idx').on(t.kind, t.startsAt)],
);

/** Curated lists of stories ("Lagos after dark", "Five-minute reads"). */
export const collections = pgTable('collections', {
  id: id(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  /** Only published collections show on Explore. */
  published: boolean('published').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  ...timestamps,
});

export const collectionItems = pgTable(
  'collection_items',
  {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.storyId] }), index('collection_items_story_idx').on(t.storyId)],
);

export type FeaturedItemRow = typeof featuredItems.$inferSelect;
export type CollectionRow = typeof collections.$inferSelect;
