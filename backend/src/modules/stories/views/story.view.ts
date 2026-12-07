import {
  AdminStoryList,
  SegmentsResponse,
  StudioStory,
  StudioStoryDetail,
  StudioStoryList,
  type SegmentResponse,
} from '@pods/contracts';
import type { Segment } from '../models/segment.model';
import type { Page, Story, StoryWithCreator } from '../models/story.model';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const studioFields = (s: Story) => ({
  id: s.id,
  title: s.title,
  slug: s.slug,
  status: s.status,
  coverColor: s.coverColor,
  coverMediaId: s.coverMediaId,
  category: s.category,
  tags: s.tags,
  segmentCount: s.segmentCount,
  pricing: {
    access: s.access,
    priceMinor: s.priceMinor?.toString() ?? null,
    currency: s.currency,
    freeSegments: s.access === 'preview' ? s.freeSegments : s.access === 'paid' ? 0 : s.segmentCount,
  },
  scheduledAt: iso(s.scheduledAt),
  publishedAt: iso(s.publishedAt),
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
});

const segmentFields = (s: Segment): SegmentResponse => ({
  id: s.id,
  position: s.position,
  body: s.body,
  linkUrl: s.linkUrl,
  mediaId: s.mediaId,
  imageUrl: s.imageUrl ?? null,
  charCount: s.charCount,
});

/** The writer's view of their own story (Studio and editor). */
export const toStudioStoryView = (s: Story): StudioStory => StudioStory.parse(studioFields(s));

export const toStudioStoryDetailView = (s: Story, segments: Segment[]): StudioStoryDetail =>
  StudioStoryDetail.parse({ ...studioFields(s), segmentCount: segments.length, segments: segments.map(segmentFields) });

export const toStudioStoryListView = (page: Page<Story>): StudioStoryList =>
  StudioStoryList.parse({ items: page.items.map(studioFields), nextCursor: page.nextCursor });

export const toSegmentsView = (segments: Segment[]): SegmentsResponse =>
  SegmentsResponse.parse({ segments: segments.map(segmentFields) });

export const toAdminStoryListView = (page: Page<StoryWithCreator>): AdminStoryList =>
  AdminStoryList.parse({
    items: page.items.map((s) => ({ ...studioFields(s), creator: s.creator })),
    nextCursor: page.nextCursor,
  });
