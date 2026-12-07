import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type Tx, type UnitOfWork } from '../../../platform/db/tx';
import { AppError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { MqService } from '../../../platform/mq/mq.service';
import { CategoriesService } from '../../categories/services/categories.service';
import { MediaService } from '../../media/services/media.service';
import type { Segment, SegmentDraft } from '../models/segment.model';
import type { Page, Story, StoryAccess, StoryListFilter, StoryStatus, StoryWithCreator } from '../models/story.model';
import { SEGMENTS_REPOSITORY, type SegmentsRepository } from '../repositories/segments.repository';
import { STORIES_REPOSITORY, type StoriesRepository } from '../repositories/stories.repository';

export class CreatorRequiredError extends AppError {
  constructor() {
    super(
      'creator_required',
      'Only creators can write stories. Ask an admin to switch on creator mode for your account.',
      403,
    );
  }
}

export const SCHEDULE_MIN_LEAD_MS = 60_000;
export const SCHEDULE_MAX_LEAD_MS = 365 * 24 * 60 * 60 * 1000;

export interface StoryWithSegments {
  story: Story;
  segments: Segment[];
}

export interface StoryEdit {
  title?: string;
  coverColor?: string;
  coverMediaId?: string | null;
  categoryId?: string | null;
  tags?: string[];
  pricing?: { access: StoryAccess; priceMinor: bigint | null; freeSegments: number };
}

/** "The Long Rain!" + id → "the-long-rain-3f9a1c2e". The id suffix keeps slugs unique. */
export const makeSlug = (title: string, id: string) => {
  const base = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return `${base || 'story'}-${id.replace(/-/g, '').slice(-8)}`;
};

const LIVE: StoryStatus[] = ['published', 'scheduled'];

/**
 * Writing and publishing rules (PRD §5 "Create"). Only the story's creator can change it.
 * Every multi-table change runs in one transaction; events go out after it commits.
 */
@Injectable()
export class StoriesService {
  private readonly log = new Logger(StoriesService.name);

  constructor(
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(SEGMENTS_REPOSITORY) private readonly segments: SegmentsRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly categories: CategoriesService,
    private readonly mq: MqService,
    private readonly media: MediaService,
  ) {}

  /** Every image must be the writer's own finished `segment` upload. */
  private async checkSegmentMedia(ownerId: string, drafts: SegmentDraft[], tx?: Tx) {
    for (const [i, d] of drafts.entries()) {
      if (d.mediaId) await this.media.assertUsable(ownerId, d.mediaId, 'segment', `segments.${i}.mediaId`, tx);
    }
  }

  /** Signed links for the writer's own view of their segments. */
  async withImages(segments: Segment[]): Promise<Segment[]> {
    if (!segments.some((s) => s.mediaId)) return segments.map((s) => ({ ...s, imageUrl: null }));
    const urls = await this.media.signedUrls(segments.map((s) => s.mediaId));
    return segments.map((s) => ({ ...s, imageUrl: s.mediaId ? (urls.get(s.mediaId) ?? null) : null }));
  }

  private assertWriter(actor: Actor) {
    if (actor.role !== 'creator' && actor.role !== 'admin') throw new CreatorRequiredError();
  }

  /** Someone else's story looks exactly like a missing one. */
  private async owned(actor: Actor, id: string, tx?: Tx): Promise<Story> {
    this.assertWriter(actor);
    const story = await this.stories.findById(id, tx);
    if (!story || story.creatorId !== actor.id) throw new NotFoundError('story');
    return story;
  }

  private assertPublishable(story: Story, segmentCount: number) {
    const fields: Record<string, string[]> = {};
    if (!story.title.trim()) fields.title = ['Add a title before publishing'];
    if (segmentCount < 1) fields.segments = ['Add at least one segment'];
    const paywall = this.paywallProblem(story.access, story.freeSegments, segmentCount);
    if (paywall) fields.pricing = [paywall];
    if (Object.keys(fields).length) throw new ValidationError(fields, 'This story is not ready to publish');
  }

  /** A preview story needs at least one free and one paid segment. */
  private paywallProblem(access: StoryAccess, freeSegments: number, segmentCount: number): string | null {
    if (access !== 'preview' || segmentCount < 1) return null;
    if (freeSegments >= segmentCount) return `The free preview covers every segment. Make it shorter than ${segmentCount}, or make the story free.`;
    return null;
  }

  private assertNotHidden(story: Story) {
    if (story.status === 'hidden') throw new ForbiddenError('This story was hidden by moderators');
  }

  private announce(story: Story) {
    const sent = this.mq.publish('story.published', {
      storyId: story.id,
      creatorId: story.creatorId,
      publishedAt: story.publishedAt?.toISOString(),
    });
    if (!sent) this.log.warn(`story.published for ${story.id} not sent: broker unavailable`);
  }

  private checkSegmentIds(drafts: SegmentDraft[], existing: Segment[]) {
    const known = new Set(existing.map((s) => s.id));
    const seen = new Set<string>();
    drafts.forEach((d, i) => {
      if (!d.id) return;
      if (!known.has(d.id) || seen.has(d.id)) {
        throw new ValidationError({ segments: [`Segment ${i + 1} does not belong to this story`] });
      }
      seen.add(d.id);
    });
  }

  // ── Reads ──────────────────────────────────────────────────────────────
  async listMine(actor: Actor, filter: Omit<StoryListFilter, 'creatorId'>): Promise<Page<Story>> {
    this.assertWriter(actor);
    return this.stories.list({ ...filter, creatorId: actor.id });
  }

  async getMine(actor: Actor, id: string): Promise<StoryWithSegments> {
    const story = await this.owned(actor, id);
    return { story, segments: await this.withImages(await this.segments.listByStory(id)) };
  }

  listForAdmin(filter: StoryListFilter): Promise<Page<StoryWithCreator>> {
    return this.stories.listWithCreators(filter);
  }

  // ── Writes ─────────────────────────────────────────────────────────────
  async create(actor: Actor, input: { title: string; segments: SegmentDraft[] }): Promise<StoryWithSegments> {
    this.assertWriter(actor);
    if (input.segments.some((s) => s.id)) {
      throw new ValidationError({ segments: ['New stories cannot reuse segment ids'] });
    }
    const result = await this.uow.run(async (tx) => {
      await this.checkSegmentMedia(actor.id, input.segments, tx);
      const created = await this.stories.create({ creatorId: actor.id, title: input.title }, tx);
      const segments = input.segments.length ? await this.segments.replaceAll(created.id, input.segments, tx) : [];
      await this.stories.touch(created.id, tx);
      const story = (await this.stories.findById(created.id, tx))!;
      return { story, segments };
    });
    return { story: result.story, segments: await this.withImages(result.segments) };
  }

  update(actor: Actor, id: string, edit: StoryEdit): Promise<Story> {
    return this.uow.run(async (tx) => {
      const story = await this.owned(actor, id, tx);
      if (edit.title !== undefined && !edit.title.trim() && LIVE.includes(story.status)) {
        throw new ValidationError({ title: ['A published story needs a title'] });
      }
      if (edit.title !== undefined || edit.coverColor !== undefined) {
        await this.stories.update(id, { title: edit.title, coverColor: edit.coverColor }, tx);
      }
      if (edit.coverMediaId !== undefined) {
        if (edit.coverMediaId) await this.media.assertUsable(actor.id, edit.coverMediaId, 'cover', 'coverMediaId', tx);
        await this.stories.update(id, { coverMediaId: edit.coverMediaId }, tx);
      }
      if (edit.categoryId !== undefined) {
        if (edit.categoryId) {
          await this.categories.getById(edit.categoryId, tx).catch((e: unknown) => {
            throw e instanceof NotFoundError ? new ValidationError({ categoryId: ['Choose a category from the list'] }) : e;
          });
        }
        await this.stories.setCategory(id, edit.categoryId, tx);
      }
      if (edit.pricing) {
        const { access, priceMinor, freeSegments } = edit.pricing;
        if (LIVE.includes(story.status)) {
          const problem = this.paywallProblem(access, freeSegments, story.segmentCount);
          if (problem) throw new ValidationError({ pricing: [problem] });
        }
        await this.stories.update(
          id,
          { access, priceMinor: access === 'free' ? null : priceMinor, freeSegments: access === 'preview' ? freeSegments : 0 },
          tx,
        );
      }
      if (edit.tags !== undefined) {
        await this.stories.setTags(id, [...new Set(edit.tags.map((t) => t.trim().toLowerCase()))], tx);
      }
      await this.stories.touch(id, tx);
      return (await this.stories.findById(id, tx))!;
    });
  }

  async replaceSegments(actor: Actor, id: string, drafts: SegmentDraft[]): Promise<Segment[]> {
    const saved = await this.uow.run(async (tx) => {
      const story = await this.owned(actor, id, tx);
      if (!drafts.length && LIVE.includes(story.status)) {
        throw new ValidationError({ segments: ['A published story needs at least one segment'] });
      }
      this.checkSegmentIds(drafts, await this.segments.listByStory(id, tx));
      await this.checkSegmentMedia(actor.id, drafts, tx);
      if (LIVE.includes(story.status)) {
        const problem = this.paywallProblem(story.access, story.freeSegments, drafts.length);
        if (problem) throw new ValidationError({ pricing: [problem] });
      }
      const segments = await this.segments.replaceAll(id, drafts, tx);
      await this.stories.touch(id, tx);
      return segments;
    });
    return this.withImages(saved);
  }

  async publish(actor: Actor, id: string, now = new Date()): Promise<Story> {
    const { story, changed } = await this.uow.run(async (tx) => {
      const s = await this.owned(actor, id, tx);
      this.assertNotHidden(s);
      if (s.status === 'published') return { story: s, changed: false };
      this.assertPublishable(s, s.segmentCount);
      const published = await this.stories.update(
        id,
        { status: 'published', publishedAt: now, scheduledAt: null, slug: s.slug ?? makeSlug(s.title, s.id) },
        tx,
      );
      return { story: published, changed: true };
    });
    if (changed) this.announce(story);
    return story;
  }

  async schedule(actor: Actor, id: string, at: Date, now = new Date()): Promise<Story> {
    const lead = at.getTime() - now.getTime();
    if (lead < SCHEDULE_MIN_LEAD_MS) throw new ValidationError({ at: ['Pick a time at least a minute from now'] });
    if (lead > SCHEDULE_MAX_LEAD_MS) throw new ValidationError({ at: ['Pick a time within the next year'] });
    return this.uow.run(async (tx) => {
      const s = await this.owned(actor, id, tx);
      this.assertNotHidden(s);
      if (s.status === 'published') {
        throw new ConflictError('already_published', 'This story is already live. Unpublish it first to schedule it.');
      }
      this.assertPublishable(s, s.segmentCount);
      return this.stories.update(id, { status: 'scheduled', scheduledAt: at }, tx);
    });
  }

  unpublish(actor: Actor, id: string): Promise<Story> {
    return this.uow.run(async (tx) => {
      const s = await this.owned(actor, id, tx);
      if (!LIVE.includes(s.status)) return s;
      return this.stories.update(id, { status: 'draft', scheduledAt: null, publishedAt: null }, tx);
    });
  }

  async delete(actor: Actor, id: string): Promise<void> {
    await this.uow.run(async (tx) => {
      await this.owned(actor, id, tx);
      await this.stories.softDelete(id, tx);
    });
  }

  /**
   * Worker job: publishes scheduled stories whose time has come. A story that stopped being
   * publishable (e.g. its segments were removed) goes back to draft instead.
   */
  async publishDue(now = new Date(), batch = 50): Promise<{ published: number; reverted: number }> {
    let published = 0;
    let reverted = 0;
    for (const id of await this.stories.findDueScheduled(now, batch)) {
      const result = await this.uow.run(async (tx) => {
        const s = await this.stories.findById(id, tx);
        if (!s || s.status !== 'scheduled' || !s.scheduledAt || s.scheduledAt > now) return null;
        if (!s.title.trim() || s.segmentCount < 1) {
          await this.stories.update(id, { status: 'draft', scheduledAt: null }, tx);
          return 'reverted' as const;
        }
        return this.stories.update(
          id,
          { status: 'published', publishedAt: now, scheduledAt: null, slug: s.slug ?? makeSlug(s.title, s.id) },
          tx,
        );
      });
      if (result === 'reverted') reverted++;
      else if (result) {
        published++;
        this.announce(result);
      }
    }
    return { published, reverted };
  }
}
