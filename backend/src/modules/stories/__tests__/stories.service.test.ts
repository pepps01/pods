import { beforeEach, describe, expect, it } from 'vitest';
import type { MqService } from '../../../platform/mq/mq.service';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { actor, FakeStorage, fakeMedia, fakeUow } from '../../__tests__/fakes';
import { InMemoryMediaRepository } from '../../media/repositories/media.repository.memory';
import type { MediaService } from '../../media/services/media.service';
import { InMemoryCategoriesRepository } from '../../categories/repositories/categories.repository.memory';
import { CategoriesService } from '../../categories/services/categories.service';
import { InMemorySegmentsRepository } from '../repositories/segments.repository.memory';
import { InMemoryStoriesRepository } from '../repositories/stories.repository.memory';
import { CreatorRequiredError, makeSlug, StoriesService } from '../services/stories.service';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const OTHER = '0193a1b2-0000-7000-8000-00000000000b';
const FICTION = { id: '0193a1b2-0000-7000-8000-0000000000c1', name: 'Fiction', slug: 'fiction', sortOrder: 0 };

class FakeMq {
  readonly sent: { key: string; payload: unknown }[] = [];
  publish(key: string, payload: unknown) {
    this.sent.push({ key, payload });
    return true;
  }
}

describe('StoriesService', () => {
  let service: StoriesService;
  let storiesRepo: InMemoryStoriesRepository;
  let mq: FakeMq;
  let media: MediaService;
  let storage: FakeStorage;
  const writer = actor(WRITER, 'creator');

  beforeEach(() => {
    const segments = new InMemorySegmentsRepository();
    storiesRepo = new InMemoryStoriesRepository(segments, [FICTION]);
    mq = new FakeMq();
    storage = new FakeStorage();
    media = fakeMedia(new InMemoryMediaRepository(), storage);
    service = new StoriesService(
      storiesRepo,
      segments,
      fakeUow,
      new CategoriesService(new InMemoryCategoriesRepository([FICTION])),
      mq as unknown as MqService,
      media,
    );
  });

  const upload = async (kind: 'cover' | 'segment', who = writer, finish = true) => {
    const t = await media.createUpload(who, { kind, contentType: 'image/jpeg', bytes: 1000 });
    storage.uploaded.add(t.media.key);
    if (finish) await media.complete(who, t.media.id);
    return t.media.id;
  };

  describe('images', () => {
    it('sets a cover from a finished upload of the writer', async () => {
      const { story } = await draft();
      const cover = await upload('cover');
      expect((await service.update(writer, story.id, { coverMediaId: cover })).coverMediaId).toBe(cover);
      expect((await service.update(writer, story.id, { coverMediaId: null })).coverMediaId).toBeNull();
    });

    it('refuses unfinished, foreign or wrong-kind images', async () => {
      const { story } = await draft();
      const unfinished = await upload('cover', writer, false);
      await expect(service.update(writer, story.id, { coverMediaId: unfinished })).rejects.toBeInstanceOf(ValidationError);
      const segmentImage = await upload('segment');
      await expect(service.update(writer, story.id, { coverMediaId: segmentImage })).rejects.toBeInstanceOf(ValidationError);
      const theirs = await upload('cover', actor('0193a1b2-0000-7000-8000-0000000000ff', 'creator'));
      await expect(service.update(writer, story.id, { coverMediaId: theirs })).rejects.toBeInstanceOf(ValidationError);
    });

    it('stores segment images and signs them for the writer', async () => {
      const { story } = await draft();
      const img = await upload('segment');
      const segs = await service.replaceSegments(writer, story.id, [{ body: 'One.', mediaId: img }, { body: 'Two.' }]);
      expect(segs[0]!.mediaId).toBe(img);
      expect(segs[0]!.imageUrl).toContain('https://private.test/');
      expect(segs[1]!.imageUrl).toBeNull();
    });
  });

  const draft = (title = 'The Long Rain', bodies = ['One.', 'Two.']) =>
    service.create(writer, { title, segments: bodies.map((body) => ({ body })) });

  it('only lets creators and admins write', async () => {
    await expect(service.create(actor(OTHER, 'reader'), { title: '', segments: [] })).rejects.toBeInstanceOf(
      CreatorRequiredError,
    );
    await expect(service.create(actor(OTHER, 'admin'), { title: '', segments: [] })).resolves.toBeTruthy();
  });

  it('creates a draft with ordered segments', async () => {
    const { story, segments } = await draft();
    expect(story.status).toBe('draft');
    expect(story.segmentCount).toBe(2);
    expect(segments.map((s) => [s.position, s.body])).toEqual([
      [0, 'One.'],
      [1, 'Two.'],
    ]);
  });

  it("hides other writers' stories behind a 404", async () => {
    const { story } = await draft();
    await expect(service.getMine(actor(OTHER, 'creator'), story.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('keeps segment ids when reordering and editing, and drops removed ones', async () => {
    const { story, segments } = await draft('T', ['a', 'b', 'c']);
    const [a, b, c] = segments;
    const next = await service.replaceSegments(writer, story.id, [
      { id: c!.id, body: 'c edited' },
      { body: 'new' },
      { id: a!.id, body: 'a' },
    ]);
    expect(next.map((s) => s.body)).toEqual(['c edited', 'new', 'a']);
    expect(next[0]!.id).toBe(c!.id);
    expect(next[2]!.id).toBe(a!.id);
    expect(next.some((s) => s.id === b!.id)).toBe(false);
  });

  it("rejects segment ids from another story", async () => {
    const first = await draft();
    const second = await draft();
    await expect(
      service.replaceSegments(writer, second.story.id, [{ id: first.segments[0]!.id, body: 'x' }]),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('sets category and normalised, de-duplicated tags', async () => {
    const { story } = await draft();
    const updated = await service.update(writer, story.id, { categoryId: FICTION.id, tags: ['Love', 'love', 'lagos'] });
    expect(updated.category?.slug).toBe('fiction');
    expect(updated.tags).toEqual(['lagos', 'love']);
    await expect(
      service.update(writer, story.id, { categoryId: '0193a1b2-0000-7000-8000-0000000000ff' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('refuses to publish without a title or segments', async () => {
    const { story } = await draft('', []);
    const err = await service.publish(writer, story.id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(Object.keys((err as ValidationError).fields!)).toEqual(['title', 'segments']);
  });

  it('publishes, sets a slug once, and announces it', async () => {
    const { story } = await draft();
    const published = await service.publish(writer, story.id);
    expect(published.status).toBe('published');
    expect(published.slug).toBe(makeSlug('The Long Rain', story.id));
    expect(mq.sent).toEqual([
      { key: 'story.published', payload: expect.objectContaining({ storyId: story.id, creatorId: WRITER }) },
    ]);
    // Publishing again is a no-op; renaming keeps the slug.
    await service.publish(writer, story.id);
    expect(mq.sent).toHaveLength(1);
    expect((await service.update(writer, story.id, { title: 'Renamed' })).slug).toBe(published.slug);
  });

  it('keeps a published story non-empty', async () => {
    const { story } = await draft();
    await service.publish(writer, story.id);
    await expect(service.replaceSegments(writer, story.id, [])).rejects.toBeInstanceOf(ValidationError);
    await expect(service.update(writer, story.id, { title: '  ' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('schedules within a minute to a year, then the worker publishes it when due', async () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const { story } = await draft();
    await expect(service.schedule(writer, story.id, new Date('2026-12-07T10:00:30Z'), now)).rejects.toBeInstanceOf(
      ValidationError,
    );
    const at = new Date('2026-12-07T12:00:00Z');
    expect((await service.schedule(writer, story.id, at, now)).status).toBe('scheduled');

    expect(await service.publishDue(new Date('2026-12-07T11:59:59Z'))).toEqual({ published: 0, reverted: 0 });
    expect(await service.publishDue(at)).toEqual({ published: 1, reverted: 0 });
    const live = (await service.getMine(writer, story.id)).story;
    expect(live.status).toBe('published');
    expect(live.publishedAt).toEqual(at);
    expect(mq.sent).toHaveLength(1);
  });

  it('cannot schedule a story that is already live', async () => {
    const { story } = await draft();
    await service.publish(writer, story.id);
    await expect(
      service.schedule(writer, story.id, new Date(Date.now() + 3_600_000)),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('unpublishes back to draft and soft-deletes', async () => {
    const { story } = await draft();
    await service.publish(writer, story.id);
    const back = await service.unpublish(writer, story.id);
    expect(back.status).toBe('draft');
    expect(back.publishedAt).toBeNull();
    await service.delete(writer, story.id);
    await expect(service.getMine(writer, story.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('will not publish a story hidden by moderators', async () => {
    const { story } = await draft();
    await storiesRepo.update(story.id, { status: 'hidden' });
    await expect(service.publish(writer, story.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('lists only my stories, filtered by status', async () => {
    await draft('A');
    const b = await draft('B');
    await service.publish(writer, b.story.id);
    await service.create(actor(OTHER, 'creator'), { title: 'Not mine', segments: [] });
    expect((await service.listMine(writer, { limit: 10 })).items.map((s) => s.title)).toEqual(['B', 'A']);
    expect((await service.listMine(writer, { status: 'published', limit: 10 })).items.map((s) => s.title)).toEqual([
      'B',
    ]);
  });
});

describe('makeSlug', () => {
  it('builds a readable, unique slug', () => {
    expect(makeSlug('Ọ̀rẹ́ mi: The Long Rain!', '0193a1b2-0000-7000-8000-00000000abcd')).toBe(
      'ore-mi-the-long-rain-0000abcd',
    );
    expect(makeSlug('!!!', '0193a1b2-0000-7000-8000-00000000abcd')).toBe('story-0000abcd');
  });
});
