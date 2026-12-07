import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import type { MqService } from '../../../platform/mq/mq.service';
import { actor, fakeMedia, fakeUow } from '../../__tests__/fakes';
import { InMemoryCategoriesRepository } from '../../categories/repositories/categories.repository.memory';
import { CategoriesService } from '../../categories/services/categories.service';
import { InMemorySegmentsRepository } from '../../stories/repositories/segments.repository.memory';
import { InMemoryStoriesRepository } from '../../stories/repositories/stories.repository.memory';
import { StoriesService } from '../../stories/services/stories.service';
import { InMemoryPaymentsRepository } from '../../payments/repositories/payments.repositories.memory';
import { EntitlementsService } from '../../payments/services/entitlements.service';
import { InMemoryEngagementRepository } from '../../social/repositories/social.repositories.memory';
import { InMemoryReadingRepository } from '../repositories/reading.repository.memory';
import { ReaderService, resumePoint } from '../services/reader.service';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const READER = '0193a1b2-0000-7000-8000-00000000000b';
const ADMIN = '0193a1b2-0000-7000-8000-00000000000c';

const text = (x: { locked: boolean; body?: string }) => (x.locked ? null : x.body);

describe('ReaderService', () => {
  let writing: StoriesService;
  let reader: ReaderService;
  let reading: InMemoryReadingRepository;
  let engagement: InMemoryEngagementRepository;
  let paid: InMemoryPaymentsRepository;
  let stories: InMemoryStoriesRepository;
  const writer = actor(WRITER, 'creator');
  const me = actor(READER, 'reader');

  beforeEach(() => {
    const segments = new InMemorySegmentsRepository();
    stories = new InMemoryStoriesRepository(segments, [], [
      { id: WRITER, username: 'ada', displayName: 'Ada' },
    ]);
    reading = new InMemoryReadingRepository();
    writing = new StoriesService(
      stories,
      segments,
      fakeUow,
      new CategoriesService(new InMemoryCategoriesRepository([])),
      { publish: () => true } as unknown as MqService,
      fakeMedia(),
    );
    engagement = new InMemoryEngagementRepository(stories);
    paid = new InMemoryPaymentsRepository();
    reader = new ReaderService(stories, segments, reading, engagement, new EntitlementsService(paid), fakeMedia());
  });

  const published = async (title = 'The Long Rain', bodies = ['One.', 'Two.', 'Three.', 'Four.']) => {
    const { story } = await writing.create(writer, { title, segments: bodies.map((body) => ({ body })) });
    return writing.publish(writer, story.id);
  };

  it('opens a published story by id or slug, for anyone', async () => {
    const s = await published();
    const byId = await reader.open(null, s.id);
    expect(byId.story.creator.username).toBe('ada');
    expect(byId.progress).toBeNull();
    expect((await reader.open(me, s.slug!)).story.id).toBe(s.id);
  });

  it('hides drafts from everyone but the writer and admins', async () => {
    const { story } = await writing.create(writer, { title: 'Secret', segments: [{ body: 'x' }] });
    await expect(reader.open(null, story.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(reader.open(me, story.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(reader.segmentWindow(me, story.id, 0, 10)).rejects.toBeInstanceOf(NotFoundError);
    expect((await reader.open(writer, story.id)).isOwner).toBe(true);
    expect((await reader.open(actor(ADMIN, 'admin'), story.id)).isOwner).toBe(false);
  });

  it('rejects refs that are neither an id nor a slug', async () => {
    await expect(reader.open(null, 'DROP TABLE')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('pages segments', async () => {
    const s = await published();
    const first = await reader.segmentWindow(null, s.id, 0, 3);
    expect(first.items.map((x) => text(x))).toEqual(['One.', 'Two.', 'Three.']);
    expect(first).toMatchObject({ total: 4, nextFrom: 3 });
    const rest = await reader.segmentWindow(null, s.id, 3, 3);
    expect(rest).toMatchObject({ total: 4, nextFrom: null });
  });

  it('saves progress and resumes there; the last segment finishes the story', async () => {
    const s = await published();
    const segs = (await reader.segmentWindow(me, s.id, 0, 10)).items;
    await reader.saveProgress(me, s.id, segs[2]!.id);
    expect((await reader.open(me, s.id)).progress).toEqual({ segmentId: segs[2]!.id, position: 2, completed: false });
    expect((await reader.library(me, true, undefined, 10)).items).toHaveLength(1);

    await reader.saveProgress(me, s.id, segs[3]!.id);
    expect((await reader.open(me, s.id)).progress?.completed).toBe(true);
    // Finished stories leave "Continue reading" but stay in the history.
    expect((await reader.library(me, true, undefined, 10)).items).toHaveLength(0);
    expect((await reader.library(me, false, undefined, 10)).items).toHaveLength(1);
    // Reading again from the start keeps it finished.
    await reader.saveProgress(me, s.id, segs[0]!.id);
    expect((await reader.open(me, s.id)).progress).toMatchObject({ position: 0, completed: true });
  });

  it('keeps the place when the writer reorders, and falls back when the segment is deleted', async () => {
    const s = await published();
    const segs = (await reader.segmentWindow(me, s.id, 0, 10)).items;
    await reader.saveProgress(me, s.id, segs[2]!.id);

    // Move "Three." to the front: the reader stays on it.
    await writing.replaceSegments(writer, s.id, [segs[2]!, segs[0]!, segs[1]!, segs[3]!].map((x) => ({ id: x.id, body: text(x)! })));
    expect((await reader.open(me, s.id)).progress).toMatchObject({ segmentId: segs[2]!.id, position: 0 });

    // Delete it: the reader resumes at the nearest earlier segment.
    await reader.saveProgress(me, s.id, segs[1]!.id); // now at position 2
    await writing.replaceSegments(writer, s.id, [segs[2]!, segs[0]!, segs[3]!].map((x) => ({ id: x.id, body: text(x)! })));
    expect((await reader.open(me, s.id)).progress).toMatchObject({ segmentId: segs[0]!.id, position: 1 });
  });

  it('refuses progress on unknown segments or stories the caller cannot read', async () => {
    const s = await published();
    await expect(reader.saveProgress(me, s.id, WRITER)).rejects.toBeInstanceOf(NotFoundError);
    const { story } = await writing.create(writer, { title: 'Draft', segments: [{ body: 'x' }] });
    const [seg] = (await reader.segmentWindow(writer, story.id, 0, 1)).items;
    await expect(reader.saveProgress(me, story.id, seg!.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('drops stories from the library once they are unpublished', async () => {
    const s = await published();
    const [seg] = (await reader.segmentWindow(me, s.id, 0, 1)).items;
    await reader.saveProgress(me, s.id, seg!.id);
    await writing.unpublish(writer, s.id);
    expect((await reader.library(me, false, undefined, 10)).items).toHaveLength(0);
  });

  it('lists the latest stories with a stable cursor', async () => {
    const a = await published('A');
    await new Promise((r) => setTimeout(r, 5));
    const b = await published('B');
    const page1 = await reader.latest(undefined, 1);
    expect(page1.items.map((s) => s.id)).toEqual([b.id]);
    const page2 = await reader.latest(page1.nextCursor!, 1);
    expect(page2.items.map((s) => s.id)).toEqual([a.id]);
    expect(page2.nextCursor).toBeNull();
    await expect(reader.latest('nope', 1)).rejects.toBeInstanceOf(ValidationError);
  });

  it('suggests more from the same writer, without the story itself', async () => {
    const a = await published('A');
    const b = await published('B');
    const related = await reader.related(null, a.id, 5);
    expect(related.map((s) => s.id)).toEqual([b.id]);
  });
  it('sends no text past the paywall until the story is bought', async () => {
    const { story } = await writing.create(writer, { title: 'Pay', segments: ['One.', 'Two.', 'Three.'].map((body) => ({ body })) });
    await writing.update(writer, story.id, { pricing: { access: 'preview', priceMinor: 20_000n, freeSegments: 1 } });
    await writing.publish(writer, story.id);

    const anon = await reader.segmentWindow(null, story.id, 0, 10);
    expect(anon.items.map((x) => text(x))).toEqual(['One.', null, null]);
    expect(JSON.stringify(anon.items)).not.toContain('Two.');
    expect(await reader.open(me, story.id)).toMatchObject({ freeSegments: 1, unlocked: false });

    expect((await reader.segmentWindow(writer, story.id, 0, 10)).items.every((x) => !x.locked)).toBe(true);
    paid.purchases.push({ userId: READER, storyId: story.id, paymentId: 'p', priceMinor: 20_000n, currency: 'NGN', refundedAt: null });
    expect((await reader.segmentWindow(me, story.id, 1, 10)).items.map((x) => text(x))).toEqual(['Two.', 'Three.']);
    expect((await reader.open(me, story.id)).unlocked).toBe(true);
  });

  it('locks every segment of a fully paid story', async () => {
    const { story } = await writing.create(writer, { title: 'All paid', segments: [{ body: 'A.' }, { body: 'B.' }] });
    await writing.update(writer, story.id, { pricing: { access: 'paid', priceMinor: 10_000n, freeSegments: 0 } });
    await writing.publish(writer, story.id);
    expect((await reader.segmentWindow(null, story.id, 0, 10)).items.every((x) => x.locked)).toBe(true);
  });

  it('will not publish a preview that gives everything away', async () => {
    const { story } = await writing.create(writer, { title: 'Oops', segments: [{ body: 'A.' }, { body: 'B.' }] });
    await writing.update(writer, story.id, { pricing: { access: 'preview', priceMinor: 10_000n, freeSegments: 2 } });
    await expect(writing.publish(writer, story.id)).rejects.toMatchObject({ fields: { pricing: [expect.stringContaining('every segment')] } });
    await writing.update(writer, story.id, { pricing: { access: 'preview', priceMinor: 10_000n, freeSegments: 1 } });
    await writing.publish(writer, story.id);
    await expect(writing.replaceSegments(writer, story.id, [{ body: 'A.' }])).rejects.toBeInstanceOf(ValidationError);
  });

  it('lists saved stories newest first, with progress once opened', async () => {
    const a = await published('First');
    const b = await published('Second');
    await engagement.bookmark(READER, a.id);
    await engagement.bookmark(READER, b.id);
    const segs = (await reader.segmentWindow(me, a.id, 0, 10)).items;
    await reader.saveProgress(me, a.id, segs[1]!.id);

    const page = await reader.saved(me, undefined, 1);
    expect(page.items.map((e) => e.story.title)).toEqual(['Second']);
    expect(page.items[0]!.progress).toBeNull();
    const next = await reader.saved(me, page.nextCursor!, 1);
    expect(next.items[0]!.story.title).toBe('First');
    expect(next.items[0]!.progress?.position).toBe(1);
    expect(next.nextCursor).toBeNull();
  });

});

describe('resumePoint', () => {
  const rec = (segmentId: string, position: number) => ({
    id: 'r',
    userId: 'u',
    storyId: 's',
    segmentId,
    position,
    completedAt: null,
    startedAt: new Date(),
    lastReadAt: new Date(),
  });
  const segs = [
    { id: 'a', position: 0 },
    { id: 'b', position: 1 },
  ];
  it('clamps to the story when segments were removed from the end', () => {
    expect(resumePoint(rec('gone', 9), segs)).toMatchObject({ segmentId: 'b', position: 1 });
  });
  it('starts at the beginning when the first segment was deleted', () => {
    expect(resumePoint(rec('gone', 0), segs)).toMatchObject({ segmentId: 'a', position: 0 });
  });
  it('handles a story with no segments', () => {
    expect(resumePoint(rec('gone', 3), [])).toEqual({ segmentId: null, position: 0, completed: false });
  });

});
