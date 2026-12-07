import { index, integer, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id } from './_columns';
import { stories } from './stories';
import { users } from './identity';

/**
 * One row per (reader, story): where they are and when they last read. `segment_id` has no
 * foreign key on purpose: when a writer deletes that segment we still know which one it was
 * and fall back to `position` (the nearest earlier segment).
 */
export const readingHistory = pgTable(
  'reading_history',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    segmentId: uuid('segment_id').notNull(),
    position: integer('position').notNull(),
    /** Set the first time the reader reaches the last segment; reading again keeps it. */
    completedAt: timestamp('completed_at', { withTimezone: true }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('reading_history_user_story_uq').on(t.userId, t.storyId),
    index('reading_history_user_last_read_idx').on(t.userId, t.lastReadAt.desc()),
  ],
);

export type ReadingHistoryRow = typeof readingHistory.$inferSelect;
