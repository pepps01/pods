import { Inject, Injectable } from '@nestjs/common';
import { uuidv7 } from 'uuidv7';
import type { Actor } from '../../../platform/auth/actor';
import type { Tx } from '../../../platform/db/tx';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import { STORAGE, type StoragePort } from '../../../platform/storage/storage.port';
import { type Media, type MediaKind, mediaKey, visibilityOf } from '../models/media.model';
import { MEDIA_REPOSITORY, type MediaRepository } from '../repositories/media.repository';

export interface UploadTicket {
  media: Media;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: Date;
}

/** Segment image links last long enough to read a story, and no longer. */
export const SEGMENT_IMAGE_TTL_SECONDS = 15 * 60;

/**
 * Image uploads. Clients PUT the file straight to storage with a presigned URL, then call
 * complete; the API never streams image bytes. Covers and avatars are public, segment images
 * are private and only handed out (signed) to readers who may see the segment.
 */
@Injectable()
export class MediaService {
  constructor(
    @Inject(MEDIA_REPOSITORY) private readonly media: MediaRepository,
    @Inject(STORAGE) private readonly storage: StoragePort,
    private readonly limiter: RateLimiter,
  ) {}

  async createUpload(actor: Actor, input: { kind: MediaKind; contentType: string; bytes: number }, now = new Date()): Promise<UploadTicket> {
    if (input.kind !== 'avatar' && actor.role !== 'creator' && actor.role !== 'admin') {
      throw new ValidationError({ kind: ['Only creators can upload story images'] });
    }
    await this.limiter.consume(`media:${actor.id}`, 60, 3600, 'Too many uploads. Try again in an hour.');
    const id = uuidv7();
    const key = mediaKey(input.kind, id, input.contentType, now);
    const presigned = await this.storage.presignUpload(key, input.contentType, visibilityOf(input.kind), input.bytes);
    const media = await this.media.create({ id, ownerId: actor.id, kind: input.kind, key, mime: input.contentType, bytes: input.bytes });
    return { media, uploadUrl: presigned.url, headers: { 'Content-Type': input.contentType }, expiresAt: presigned.expiresAt };
  }

  /** Called after the PUT. Fails if the file never arrived. */
  async complete(actor: Actor, id: string): Promise<Media> {
    const m = await this.media.findById(id);
    if (!m || m.ownerId !== actor.id) throw new NotFoundError('media');
    if (m.status === 'ready') return m;
    if (!(await this.storage.exists(m.key, visibilityOf(m.kind)))) {
      throw new ValidationError({ file: ['The upload has not finished. Upload the file, then try again.'] });
    }
    await this.media.markReady(id);
    return { ...m, status: 'ready' };
  }

  /** Where `GET /media/:id` redirects. Only finished public images. */
  async publicUrl(id: string): Promise<string> {
    const m = await this.media.findById(id);
    if (!m || m.status !== 'ready' || visibilityOf(m.kind) !== 'public') throw new NotFoundError('media');
    return this.storage.publicUrl(m.key);
  }

  /** Writers may only attach their own finished uploads of the right kind. */
  async assertUsable(ownerId: string, id: string, kind: MediaKind, field: string, tx?: Tx): Promise<void> {
    const m = await this.media.findById(id, tx);
    if (!m || m.ownerId !== ownerId || m.kind !== kind) throw new ValidationError({ [field]: ['Upload the image first'] });
    if (m.status !== 'ready') throw new ValidationError({ [field]: ['The image upload has not finished'] });
  }

  /** Short-lived links for private (segment) images, keyed by media id. */
  async signedUrls(ids: (string | null)[]): Promise<Map<string, string>> {
    const wanted = [...new Set(ids.filter((x): x is string => !!x))];
    const out = new Map<string, string>();
    for (const m of await this.media.findMany(wanted)) {
      if (m.status !== 'ready') continue;
      out.set(m.id, visibilityOf(m.kind) === 'public' ? this.storage.publicUrl(m.key) : await this.storage.presignDownload(m.key, SEGMENT_IMAGE_TTL_SECONDS));
    }
    return out;
  }
}
