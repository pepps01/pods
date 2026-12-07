import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError } from '../../../platform/http/app-error';
import { decodeKeyset as decodeCursor, encodeKeyset as encodeCursor } from '../../../platform/http/cursor';
import type { Segment } from '../../stories/models/segment.model';
import type { Story, StoryWithCreator } from '../../stories/models/story.model';
import { SEGMENTS_REPOSITORY, type SegmentsRepository } from '../../stories/repositories/segments.repository';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { canReadStory } from '../../stories/services/story-access';
import type { ReadingRecord } from '../models/reading.model';
import { READING_REPOSITORY, type ReadingRepository } from '../repositories/reading.repository';
import { EntitlementsService } from '../../payments/services/entitlements.service';
import { MediaService } from '../../media/services/media.service';
import { ENGAGEMENT_REPOSITORY, type EngagementRepository } from '../../social/repositories/engagement.repository';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9-]{1,80}$/;

export interface ResumePoint {
  segmentId: string | null;
  position: number;
  completed: boolean;
}

export interface OpenedStory {
  story: StoryWithCreator;
  isOwner: boolean;
  progress: ResumePoint | null;
  /** Segments before the paywall. */
  freeSegments: number;
  /** May read every segment (free, bought, writer or admin). */
  unlocked: boolean;
}

/** A segment as the reader receives it: locked ones carry no text. */
export type WindowItem = (Segment & { locked: false }) | { id: string; position: number; locked: true };

export interface SegmentWindow {
  items: WindowItem[];
  total: number;
  nextFrom: number | null;
}

export interface LibraryEntry {
  story: StoryWithCreator;
  /** Null for saved stories not opened yet. */
  progress: ResumePoint | null;
  /** Last read, or (Saved tab) when it was saved. */
  lastReadAt: Date;
}

export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Where to reopen a story. The saved segment if it still exists; otherwise the nearest
 * earlier one (PRD §7: edits must not lose a reader's place).
 */
export function resumePoint(record: ReadingRecord, segments: Pick<Segment, 'id' | 'position'>[]): ResumePoint {
  const completed = record.completedAt !== null;
  if (!segments.length) return { segmentId: null, position: 0, completed };
  const same = segments.find((s) => s.id === record.segmentId);
  if (same) return { segmentId: same.id, position: same.position, completed };
  const fallback = segments[Math.max(0, Math.min(record.position - 1, segments.length - 1))]!;
  return { segmentId: fallback.id, position: fallback.position, completed };
}

/**
 * Reading published stories (PRD §5 "Story reader"). Anyone may read a published story;
 * drafts, scheduled and hidden stories are visible only to their writer and to admins,
 * and look missing to everyone else.
 */
@Injectable()
export class ReaderService {
  constructor(
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(SEGMENTS_REPOSITORY) private readonly segments: SegmentsRepository,
    @Inject(READING_REPOSITORY) private readonly reading: ReadingRepository,
    @Inject(ENGAGEMENT_REPOSITORY) private readonly engagement: EngagementRepository,
    private readonly entitlements: EntitlementsService,
    private readonly media: MediaService,
  ) {}

  private canRead(actor: Actor | null, s: Story) {
    return canReadStory(actor, s);
  }

  private async readable(actor: Actor | null, id: string): Promise<Story> {
    const story = await this.stories.findById(id);
    if (!story || !this.canRead(actor, story)) throw new NotFoundError('story');
    return story;
  }

  /** By id or share slug, with the caller's resume point. */
  async open(actor: Actor | null, ref: string): Promise<OpenedStory> {
    const lookup = UUID.test(ref) ? { id: ref } : SLUG.test(ref) ? { slug: ref } : null;
    const story = lookup ? await this.stories.findWithCreator(lookup) : null;
    if (!story || !this.canRead(actor, story)) throw new NotFoundError('story');
    let progress: ResumePoint | null = null;
    if (actor) {
      const record = await this.reading.find(actor.id, story.id);
      if (record) progress = resumePoint(record, await this.segments.listByStory(story.id));
    }
    return {
      story,
      isOwner: actor?.id === story.creatorId,
      progress,
      freeSegments: this.entitlements.freeSegments(story),
      unlocked: await this.entitlements.unlocked(actor, story),
    };
  }

  async segmentWindow(actor: Actor | null, storyId: string, from: number, limit: number): Promise<SegmentWindow> {
    const story = await this.readable(actor, storyId);
    const all = await this.segments.listByStory(storyId);
    // Text past the paywall is only sent to readers who may read it (PRD §8).
    const free = this.entitlements.freeSegments({ ...story, segmentCount: all.length });
    const open = free >= all.length || (await this.entitlements.unlocked(actor, story));
    const page = all.slice(from, from + limit);
    const visible = (s: Segment) => open || s.position < free;
    // Images are signed only for segments the reader may see.
    const urls = await this.media.signedUrls(page.filter(visible).map((s) => s.mediaId));
    const items = page.map(
      (s): WindowItem =>
        visible(s)
          ? { ...s, imageUrl: s.mediaId ? (urls.get(s.mediaId) ?? null) : null, locked: false }
          : { id: s.id, position: s.position, locked: true },
    );
    const next = from + items.length;
    return { items, total: all.length, nextFrom: next < all.length ? next : null };
  }

  /** More from the same writer first, then the newest stories from everyone else. */
  async related(actor: Actor | null, storyId: string, limit: number): Promise<StoryWithCreator[]> {
    const story = await this.readable(actor, storyId);
    const own = await this.stories.listPublished({ creatorId: story.creatorId, excludeIds: [story.id], limit });
    if (own.length >= limit) return own;
    const others = await this.stories.listPublished({
      excludeIds: [story.id, ...own.map((s) => s.id)],
      limit: limit - own.length,
    });
    return [...own, ...others];
  }

  async latest(cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    const after = decodeCursor(cursor);
    const rows = await this.stories.listPublished({
      after: after && { publishedAt: after.at, id: after.id },
      limit: limit + 1,
    });
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return { items, nextCursor: rows.length > limit && last ? encodeCursor(last.publishedAt!, last.id) : null };
  }

  /** Saves where the caller is. Reaching the last segment marks the story finished. */
  async saveProgress(actor: Actor, storyId: string, segmentId: string): Promise<void> {
    await this.readable(actor, storyId);
    const all = await this.segments.listByStory(storyId);
    const segment = all.find((s) => s.id === segmentId);
    // The writer may have just deleted it; the next save will carry a current segment.
    if (!segment) throw new NotFoundError('segment');
    const { created } = await this.reading.upsert({
      userId: actor.id,
      storyId,
      segmentId,
      position: segment.position,
      finished: segment.position === all.length - 1,
      at: new Date(),
    });
    if (created) await this.stories.incrementReads(storyId);
  }

  /** The caller's reading history. Stories that were deleted or hidden since drop out. */
  async library(actor: Actor, unfinishedOnly: boolean, cursor: string | undefined, limit: number): Promise<Paged<LibraryEntry>> {
    const after = decodeCursor(cursor);
    const records = await this.reading.list({
      userId: actor.id,
      unfinishedOnly,
      after: after && { lastReadAt: after.at, id: after.id },
      limit: limit + 1,
    });
    const page = records.slice(0, limit);
    const stories = new Map((await this.stories.findManyWithCreators(page.map((r) => r.storyId))).map((s) => [s.id, s]));
    const items = page.flatMap((r): LibraryEntry[] => {
      const story = stories.get(r.storyId);
      if (!story || !this.canRead(actor, story)) return [];
      const position = Math.max(0, Math.min(r.position, story.segmentCount - 1));
      return [{ story, lastReadAt: r.lastReadAt, progress: { segmentId: r.segmentId, position, completed: r.completedAt !== null } }];
    });
    const last = page[page.length - 1];
    return { items, nextCursor: records.length > limit && last ? encodeCursor(last.lastReadAt, last.id) : null };
  }

  /** Bookmarked stories, newest saves first, with reading progress where there is some. */
  async saved(actor: Actor, cursor: string | undefined, limit: number): Promise<Paged<LibraryEntry>> {
    const rows = await this.engagement.saved(actor.id, decodeCursor(cursor), limit + 1);
    const page = rows.slice(0, limit);
    const stories = new Map((await this.stories.findManyWithCreators(page.map((r) => r.storyId))).map((s) => [s.id, s]));
    const items = await Promise.all(
      page.map(async (r): Promise<LibraryEntry | null> => {
        const story = stories.get(r.storyId);
        if (!story || !this.canRead(actor, story)) return null;
        const rec = await this.reading.find(actor.id, story.id);
        const progress = rec
          ? { segmentId: rec.segmentId, position: Math.max(0, Math.min(rec.position, story.segmentCount - 1)), completed: rec.completedAt !== null }
          : null;
        return { story, progress, lastReadAt: r.createdAt };
      }),
    );
    const last = page[page.length - 1];
    return {
      items: items.filter((e): e is LibraryEntry => e !== null),
      nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.storyId) : null,
    };
  }
}
