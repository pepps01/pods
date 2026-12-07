import { SEGMENT_MAX_CHARS, STORY_MAX_SEGMENTS } from '@pods/segmenter';
import { z } from 'zod';
import { CategoryResponse } from './categories.js';
import { StoryPricing, StoryPricingInput } from './payments.js';

export const StoryStatus = z.enum(['draft', 'scheduled', 'published', 'hidden']);
export type StoryStatus = z.infer<typeof StoryStatus>;

export const StoryTitle = z.string().trim().max(120, 'Keep the title under 120 characters');
export const CoverColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'A hex colour like #1F3A5F');
export const TagName = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Tags need 2+ characters')
  .max(30)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u, 'Letters, numbers and dashes');
export const MAX_TAGS = 5;

// ── Segments ────────────────────────────────────────────────────────────
export const SegmentInput = z.object({
  /** Existing segments keep their id, so readers' saved positions survive edits. Omit for new ones. */
  id: z.uuid().optional(),
  body: z
    .string()
    .trim()
    .min(1, 'A segment is empty')
    .max(SEGMENT_MAX_CHARS, `Segments can be up to ${SEGMENT_MAX_CHARS} characters`),
  linkUrl: z.url({ protocol: /^https?$/ }).max(500).nullable().optional(),
  /** A finished `segment` image upload of yours. */
  mediaId: z.uuid().nullable().optional(),
});
export type SegmentInput = z.infer<typeof SegmentInput>;

const SegmentList = z
  .array(SegmentInput)
  .max(STORY_MAX_SEGMENTS, `A story can have up to ${STORY_MAX_SEGMENTS} segments`);

export const SegmentResponse = z.object({
  id: z.uuid(),
  position: z.number().int(),
  body: z.string(),
  linkUrl: z.string().nullable(),
  mediaId: z.uuid().nullable(),
  /** Short-lived link to the segment image (private storage). */
  imageUrl: z.string().nullable(),
  charCount: z.number().int(),
});
export type SegmentResponse = z.infer<typeof SegmentResponse>;

/** PUT /stories/:id/segments: the full ordered list replaces what is stored. */
export const SegmentsReplace = z.object({ segments: SegmentList });
export type SegmentsReplace = z.infer<typeof SegmentsReplace>;

export const SegmentsResponse = z.object({ segments: z.array(SegmentResponse) });
export type SegmentsResponse = z.infer<typeof SegmentsResponse>;

// ── Writing ─────────────────────────────────────────────────────────────
export const StoryCreate = z.object({
  title: StoryTitle.default(''),
  segments: SegmentList.default([]),
});
export type StoryCreate = z.input<typeof StoryCreate>;

export const StoryUpdate = z
  .object({
    title: StoryTitle,
    coverColor: CoverColor,
    /** A finished `cover` upload of yours, or null for the colour only. */
    coverMediaId: z.uuid().nullable(),
    categoryId: z.uuid().nullable(),
    tags: z.array(TagName).max(MAX_TAGS, `Up to ${MAX_TAGS} tags`),
    pricing: StoryPricingInput,
  })
  .partial()
  .refine((p) => Object.keys(p).length > 0, { message: 'Nothing to change' });
export type StoryUpdate = z.infer<typeof StoryUpdate>;

export const ScheduleRequest = z.object({ at: z.iso.datetime({ offset: true }) });
export type ScheduleRequest = z.infer<typeof ScheduleRequest>;

// ── Studio (the writer's own stories) ───────────────────────────────────
export const StudioStory = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string().nullable(),
  status: StoryStatus,
  coverColor: z.string(),
  coverMediaId: z.uuid().nullable(),
  category: CategoryResponse.nullable(),
  tags: z.array(z.string()),
  segmentCount: z.number().int(),
  pricing: StoryPricing,
  scheduledAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type StudioStory = z.infer<typeof StudioStory>;

export const StudioStoryDetail = StudioStory.extend({ segments: z.array(SegmentResponse) });
export type StudioStoryDetail = z.infer<typeof StudioStoryDetail>;

export const StoryListQuery = z.object({
  status: StoryStatus.optional(),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type StoryListQuery = z.infer<typeof StoryListQuery>;

export const StudioStoryList = z.object({ items: z.array(StudioStory), nextCursor: z.string().nullable() });
export type StudioStoryList = z.infer<typeof StudioStoryList>;

// ── Admin ───────────────────────────────────────────────────────────────
export const AdminStory = StudioStory.extend({
  creator: z.object({ id: z.uuid(), username: z.string(), displayName: z.string() }),
});
export type AdminStory = z.infer<typeof AdminStory>;

export const AdminStoryListQuery = StoryListQuery.extend({ q: z.string().trim().max(100).optional() });
export type AdminStoryListQuery = z.infer<typeof AdminStoryListQuery>;

export const AdminStoryList = z.object({ items: z.array(AdminStory), nextCursor: z.string().nullable() });
export type AdminStoryList = z.infer<typeof AdminStoryList>;
