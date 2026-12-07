/** Domain models for stories. Independent of Drizzle row types. */
export type StoryStatus = 'draft' | 'scheduled' | 'published' | 'hidden';
/** `preview` = the first `freeSegments` are free, the rest unlock with one purchase. */
export type StoryAccess = 'free' | 'paid' | 'preview';

export interface StoryCategoryRef {
  id: string;
  name: string;
  slug: string;
}

export interface Story {
  id: string;
  creatorId: string;
  title: string;
  /** Set on first publish, then never changes. */
  slug: string | null;
  coverColor: string;
  /** A finished `cover` upload, shown instead of the colour. */
  coverMediaId: string | null;
  status: StoryStatus;
  category: StoryCategoryRef | null;
  tags: string[];
  segmentCount: number;
  /** Distinct readers who opened it. */
  readsCount: number;
  likesCount: number;
  commentsCount: number;
  access: StoryAccess;
  /** Kobo; null for free stories. */
  priceMinor: bigint | null;
  currency: string;
  /** Segments before the paywall (preview stories); 0 otherwise. */
  freeSegments: number;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface StoryCreator {
  id: string;
  username: string;
  displayName: string;
}

export interface StoryWithCreator extends Story {
  creator: StoryCreator;
}

export interface NewStory {
  creatorId: string;
  title: string;
}

export type StoryPatch = Partial<
  Pick<Story, 'title' | 'coverColor' | 'coverMediaId' | 'status' | 'slug' | 'scheduledAt' | 'publishedAt' | 'access' | 'priceMinor' | 'freeSegments'>
>;

export interface StoryListFilter {
  creatorId?: string;
  status?: StoryStatus;
  /** Matches the title (and, for admin lists, the creator's username). */
  q?: string;
  cursor?: string;
  limit: number;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** A story looked up by id or by its share slug. */
export type StoryRef = { id: string } | { slug: string };

/** Published stories, newest first; `after` is the last item of the previous page. */
export interface PublishedFilter {
  creatorId?: string;
  excludeIds?: string[];
  after?: { publishedAt: Date; id: string };
  limit: number;
}
