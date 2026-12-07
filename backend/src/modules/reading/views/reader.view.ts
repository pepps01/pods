import {
  LibraryList,
  ReaderSegmentPage,
  ReaderStory,
  StoryCardList,
  type StoryCard,
} from '@pods/contracts';
import type { StoryWithCreator } from '../../stories/models/story.model';
import type { LibraryEntry, OpenedStory, Paged, SegmentWindow } from '../services/reader.service';

/** Shared with discovery views. */
export const cardFields = (s: StoryWithCreator): StoryCard => ({
  id: s.id,
  slug: s.slug,
  title: s.title,
  coverColor: s.coverColor,
  coverMediaId: s.coverMediaId,
  category: s.category,
  tags: s.tags,
  segmentCount: s.segmentCount,
  readsCount: s.readsCount,
  access: s.access,
  priceMinor: s.priceMinor?.toString() ?? null,
  currency: s.currency,
  publishedAt: s.publishedAt ? s.publishedAt.toISOString() : null,
  creator: s.creator,
});

export const toReaderStoryView = ({ story, isOwner, progress, freeSegments, unlocked }: OpenedStory): ReaderStory =>
  ReaderStory.parse({ ...cardFields(story), status: story.status, isOwner, progress, freeSegments, unlocked });

export const toSegmentPageView = (w: SegmentWindow): ReaderSegmentPage =>
  ReaderSegmentPage.parse({
    items: w.items.map((s) =>
      s.locked ? { id: s.id, position: s.position, locked: true } : { id: s.id, position: s.position, locked: false, body: s.body, linkUrl: s.linkUrl, imageUrl: s.imageUrl ?? null },
    ),
    total: w.total,
    nextFrom: w.nextFrom,
  });

export const toStoryCardListView = (page: Paged<StoryWithCreator>): StoryCardList =>
  StoryCardList.parse({ items: page.items.map(cardFields), nextCursor: page.nextCursor });

export const toLibraryView = (page: Paged<LibraryEntry>): LibraryList =>
  LibraryList.parse({
    items: page.items.map((e) => ({ story: cardFields(e.story), progress: e.progress, lastReadAt: e.lastReadAt.toISOString() })),
    nextCursor: page.nextCursor,
  });
