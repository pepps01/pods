import { z } from 'zod';
import { CategoryResponse } from './categories.js';
import { StoryAccess, MinorAmount } from './payments.js';
import { StoryStatus } from './stories.js';

// ── Story cards (Home, related, library) ────────────────────────────────
export const StoryCreatorRef = z.object({ id: z.uuid(), username: z.string(), displayName: z.string() });
export type StoryCreatorRef = z.infer<typeof StoryCreatorRef>;

export const StoryCard = z.object({
  id: z.uuid(),
  /** Null only for unpublished stories, which only their writer (or an admin) can open. */
  slug: z.string().nullable(),
  title: z.string(),
  coverColor: z.string(),
  /** Cover image: `GET /media/:id`. Null = coloured cover. */
  coverMediaId: z.uuid().nullable(),
  category: CategoryResponse.nullable(),
  tags: z.array(z.string()),
  segmentCount: z.number().int(),
  readsCount: z.number().int(),
  access: StoryAccess,
  /** Null for free stories. */
  priceMinor: MinorAmount.nullable(),
  currency: z.string().length(3),
  publishedAt: z.iso.datetime().nullable(),
  creator: StoryCreatorRef,
});
export type StoryCard = z.infer<typeof StoryCard>;

export const StoryCardList = z.object({ items: z.array(StoryCard), nextCursor: z.string().nullable() });
export type StoryCardList = z.infer<typeof StoryCardList>;

export const FeedQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type FeedQuery = z.infer<typeof FeedQuery>;

export const RelatedQuery = z.object({ limit: z.coerce.number().int().min(1).max(20).default(6) });
export type RelatedQuery = z.infer<typeof RelatedQuery>;

// ── Reader ──────────────────────────────────────────────────────────────
export const ReadingPosition = z.object({
  /** The segment to open, already moved to the nearest earlier one if it was deleted. */
  segmentId: z.uuid().nullable(),
  position: z.number().int().min(0),
  completed: z.boolean(),
});
export type ReadingPosition = z.infer<typeof ReadingPosition>;

export const ReaderStory = StoryCard.extend({
  status: StoryStatus,
  /** The writer is reading their own story (shows "Edit" instead of "Follow"). */
  isOwner: z.boolean(),
  /** Null for anonymous readers and stories never opened before. */
  progress: ReadingPosition.nullable(),
  /** Segments before the paywall (all of them for free stories). */
  freeSegments: z.number().int(),
  /** True when the reader may read every segment: free story, bought, owner or admin. */
  unlocked: z.boolean(),
});
export type ReaderStory = z.infer<typeof ReaderStory>;

/** Locked segments (behind the paywall, not bought) never carry their text. */
export const ReaderSegment = z.discriminatedUnion('locked', [
  z.object({
    id: z.uuid(),
    position: z.number().int(),
    locked: z.literal(false),
    body: z.string(),
    linkUrl: z.string().nullable(),
    /** Short-lived link; never sent for locked segments. */
    imageUrl: z.string().nullable(),
  }),
  z.object({ id: z.uuid(), position: z.number().int(), locked: z.literal(true) }),
]);
export type ReaderSegment = z.infer<typeof ReaderSegment>;

export const ReaderSegmentsQuery = z.object({
  from: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ReaderSegmentsQuery = z.infer<typeof ReaderSegmentsQuery>;

export const ReaderSegmentPage = z.object({
  items: z.array(ReaderSegment),
  total: z.number().int(),
  /** Position to ask for next, or null at the end. */
  nextFrom: z.number().int().nullable(),
});
export type ReaderSegmentPage = z.infer<typeof ReaderSegmentPage>;

/**
 * PUT /reading-progress. The server takes the position from the segment itself, and marks
 * the story finished when that segment is the last one.
 */
export const ReadingProgressUpdate = z.object({ storyId: z.uuid(), segmentId: z.uuid() });
export type ReadingProgressUpdate = z.infer<typeof ReadingProgressUpdate>;

// ── Library ─────────────────────────────────────────────────────────────
export const LibraryTab = z.enum(['reading', 'saved', 'history']);
export type LibraryTab = z.infer<typeof LibraryTab>;

export const LibraryQuery = FeedQuery.extend({ tab: LibraryTab.default('reading') });
export type LibraryQuery = z.infer<typeof LibraryQuery>;

export const LibraryItem = z.object({
  story: StoryCard,
  /** Null for saved stories not opened yet. */
  progress: ReadingPosition.nullable(),
  /** When it was last read, or saved (Saved tab). */
  lastReadAt: z.iso.datetime(),
});
export type LibraryItem = z.infer<typeof LibraryItem>;

export const LibraryList = z.object({ items: z.array(LibraryItem), nextCursor: z.string().nullable() });
export type LibraryList = z.infer<typeof LibraryList>;
