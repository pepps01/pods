import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { actor, FakeStorage, fakeMedia } from '../../__tests__/fakes';
import { mediaKey } from '../models/media.model';
import { InMemoryMediaRepository } from '../repositories/media.repository.memory';
import type { MediaService } from '../services/media.service';

const ME = '0193a1b2-0000-7000-8000-00000000000a';
const OTHER = '0193a1b2-0000-7000-8000-00000000000b';

describe('MediaService', () => {
  let repo: InMemoryMediaRepository;
  let storage: FakeStorage;
  let media: MediaService;

  beforeEach(() => {
    repo = new InMemoryMediaRepository();
    storage = new FakeStorage();
    media = fakeMedia(repo, storage);
  });

  it('builds dated, unguessable keys', () => {
    expect(mediaKey('cover', 'abc', 'image/png', new Date('2026-12-07T00:00:00Z'))).toBe('cover/2026/12/abc.png');
  });

  it('hands out an upload URL, then completes only once the file exists', async () => {
    const me = actor(ME, 'reader');
    const t = await media.createUpload(me, { kind: 'avatar', contentType: 'image/jpeg', bytes: 2048 });
    expect(t.uploadUrl).toContain(t.media.key);
    expect(t.headers).toEqual({ 'Content-Type': 'image/jpeg' });
    await expect(media.complete(me, t.media.id)).rejects.toBeInstanceOf(ValidationError);
    storage.uploaded.add(t.media.key);
    await expect(media.complete(actor(OTHER, 'reader'), t.media.id)).rejects.toBeInstanceOf(NotFoundError);
    expect((await media.complete(me, t.media.id)).status).toBe('ready');
    expect(await media.publicUrl(t.media.id)).toBe(`https://public.test/${t.media.key}`);
  });

  it('lets only writers upload story images', async () => {
    await expect(media.createUpload(actor(ME, 'reader'), { kind: 'cover', contentType: 'image/png', bytes: 1 })).rejects.toBeInstanceOf(ValidationError);
  });

  it('never serves segment images publicly; signs them instead', async () => {
    const me = actor(ME, 'creator');
    const t = await media.createUpload(me, { kind: 'segment', contentType: 'image/webp', bytes: 10 });
    storage.uploaded.add(t.media.key);
    await media.complete(me, t.media.id);
    await expect(media.publicUrl(t.media.id)).rejects.toBeInstanceOf(NotFoundError);
    const urls = await media.signedUrls([t.media.id, null]);
    expect(urls.get(t.media.id)).toContain('https://private.test/');
  });
});
