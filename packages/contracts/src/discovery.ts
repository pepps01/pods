import { z } from 'zod';
import { CategoryResponse } from './categories.js';
import { FeedQuery, StoryCard, StoryCreatorRef } from './reading.js';

// ── People ──────────────────────────────────────────────────────────────
export const CreatorCard = z.object({
  id: z.uuid(),
  username: z.string(),
  displayName: z.string(),
  bio: z.string().nullable(),
  followerCount: z.number().int(),
  storyCount: z.number().int(),
});
export type CreatorCard = z.infer<typeof CreatorCard>;

export const PublicProfile = CreatorCard.extend({
  followingCount: z.number().int(),
  /** Writers can be followed; plain readers have no public stories. */
  isCreator: z.boolean(),
  /** Null for anonymous visitors. */
  isFollowing: z.boolean().nullable(),
  isSelf: z.boolean(),
  avatarMediaId: z.uuid().nullable(),
  joinedAt: z.iso.datetime(),
});
export type PublicProfile = z.infer<typeof PublicProfile>;

export const FollowResponse = z.object({ following: z.boolean(), followerCount: z.number().int() });
export type FollowResponse = z.infer<typeof FollowResponse>;

// ── Rings (followed writers with new stories) ───────────────────────────
export const Ring = z.object({
  creator: StoryCreatorRef,
  /** The story the ring opens: the oldest one not read yet, else the newest. */
  story: z.object({ id: z.uuid(), slug: z.string().nullable(), title: z.string(), coverColor: z.string() }),
  unseen: z.boolean(),
  newCount: z.number().int(),
});
export type Ring = z.infer<typeof Ring>;

export const RingList = z.object({ items: z.array(Ring) });
export type RingList = z.infer<typeof RingList>;

// ── Search ──────────────────────────────────────────────────────────────
export const SearchType = z.enum(['stories', 'creators', 'tags']);
export type SearchType = z.infer<typeof SearchType>;

export const SearchQuery = FeedQuery.extend({
  q: z.string().trim().min(1, 'Type something to search').max(100),
  type: SearchType.default('stories'),
});
export type SearchQuery = z.infer<typeof SearchQuery>;

export const TagResult = z.object({ name: z.string(), storyCount: z.number().int() });
export type TagResult = z.infer<typeof TagResult>;

/** Only the list matching `type` is filled. */
export const SearchResponse = z.object({
  type: SearchType,
  stories: z.array(StoryCard),
  creators: z.array(CreatorCard),
  tags: z.array(TagResult),
  nextCursor: z.string().nullable(),
});
export type SearchResponse = z.infer<typeof SearchResponse>;

// ── Explore ─────────────────────────────────────────────────────────────
export const CollectionSummary = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  stories: z.array(StoryCard),
});
export type CollectionSummary = z.infer<typeof CollectionSummary>;

export const ExploreResponse = z.object({
  categories: z.array(CategoryResponse),
  featuredStories: z.array(StoryCard),
  featuredCreators: z.array(CreatorCard),
  collections: z.array(CollectionSummary),
  trending: z.array(StoryCard),
});
export type ExploreResponse = z.infer<typeof ExploreResponse>;

// ── Admin curation ──────────────────────────────────────────────────────
export const FeaturedKind = z.enum(['story', 'creator']);
export type FeaturedKind = z.infer<typeof FeaturedKind>;

export const AdminFeaturedItem = z.object({
  id: z.uuid(),
  kind: FeaturedKind,
  refId: z.uuid(),
  /** Story title or writer name, for the table. */
  label: z.string(),
  /** Story slug or writer username, for links. */
  handle: z.string().nullable(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
  sortOrder: z.number().int(),
  active: z.boolean(),
});
export type AdminFeaturedItem = z.infer<typeof AdminFeaturedItem>;

export const AdminFeaturedList = z.object({ items: z.array(AdminFeaturedItem) });
export type AdminFeaturedList = z.infer<typeof AdminFeaturedList>;

export const FeaturedCreate = z
  .object({
    kind: FeaturedKind,
    /** Story id or slug; writer id or @username. */
    ref: z.string().trim().min(1, 'Enter a story link or a username').max(200),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    sortOrder: z.number().int().min(-1000).max(1000).default(0),
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, { message: 'End must be after start', path: ['endsAt'] });
export type FeaturedCreate = z.input<typeof FeaturedCreate>;

export const AdminCollection = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  published: z.boolean(),
  sortOrder: z.number().int(),
  stories: z.array(StoryCard.extend({ status: z.string() })),
  updatedAt: z.iso.datetime(),
});
export type AdminCollection = z.infer<typeof AdminCollection>;

export const AdminCollectionList = z.object({ items: z.array(AdminCollection) });
export type AdminCollectionList = z.infer<typeof AdminCollectionList>;

export const CollectionCreate = z.object({
  title: z.string().trim().min(2, 'Give the collection a title').max(80),
  description: z.string().trim().max(280).default(''),
});
export type CollectionCreate = z.input<typeof CollectionCreate>;

export const CollectionUpdate = z
  .object({
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(280),
    published: z.boolean(),
    sortOrder: z.number().int().min(-1000).max(1000),
    /** Full ordered list of story ids. */
    storyIds: z.array(z.uuid()).max(50, 'Up to 50 stories per collection'),
  })
  .partial()
  .refine((p) => Object.keys(p).length > 0, { message: 'Nothing to change' });
export type CollectionUpdate = z.infer<typeof CollectionUpdate>;
