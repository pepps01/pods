import { sql } from 'drizzle-orm';
import { index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id } from './_columns';
import { users } from './identity';
import { stories } from './stories';

// Account tokens, media uploads, push tokens and analytics (M1 gaps, M8, M9).

export const accountTokenPurposeEnum = pgEnum('account_token_purpose', ['verify_email', 'reset_password']);

/** One-time links sent by email. Only a SHA-256 of the token is stored. */
export const accountTokens = pgTable(
  'account_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: accountTokenPurposeEnum('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    /** For verify_email: the address being verified (it may have changed since). */
    email: text('email').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('account_tokens_hash_uq').on(t.tokenHash), index('account_tokens_user_idx').on(t.userId, t.purpose)],
);

export const mediaKindEnum = pgEnum('media_kind', ['avatar', 'cover', 'segment']);
export const mediaStatusEnum = pgEnum('media_status', ['pending', 'ready']);

/** Uploaded images. Avatars and covers are public; segment images are private (paid segments). */
export const media = pgTable(
  'media',
  {
    id: id(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: mediaKindEnum('kind').notNull(),
    key: text('key').notNull(),
    mime: text('mime').notNull(),
    bytes: integer('bytes').notNull(),
    status: mediaStatusEnum('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('media_key_uq').on(t.key), index('media_owner_idx').on(t.ownerId, t.createdAt)],
);

export const pushPlatformEnum = pgEnum('push_platform', ['ios', 'android']);

export const pushTokens = pgTable(
  'push_tokens',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    platform: pushPlatformEnum('platform').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('push_tokens_token_uq').on(t.token), index('push_tokens_user_idx').on(t.userId)],
);

export const analyticsEventEnum = pgEnum('analytics_event', ['story_open', 'segment_view', 'story_complete', 'paywall_view']);

/**
 * Reader events for creator stats (drop-off per segment). Append-only; old rows can be
 * moved to monthly partitions when volume needs it (BUILD_PLAN), which the queries allow.
 */
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: id(),
    userId: uuid('user_id'),
    anonId: text('anon_id').notNull(),
    event: analyticsEventEnum('event').notNull(),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    segmentPosition: integer('segment_position'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('analytics_story_idx').on(t.storyId, t.occurredAt),
    index('analytics_occurred_brin').using('brin', t.occurredAt),
    index('analytics_user_idx').on(t.userId).where(sql`${t.userId} is not null`),
  ],
);
