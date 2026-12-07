import { MediaItem, MediaUpload } from '@pods/contracts';
import type { Media } from '../models/media.model';
import type { UploadTicket } from '../services/media.service';

export const toMediaUploadView = (t: UploadTicket): MediaUpload =>
  MediaUpload.parse({ id: t.media.id, uploadUrl: t.uploadUrl, headers: t.headers, expiresAt: t.expiresAt.toISOString() });

/** Public kinds are served through the API's stable redirect; segments only through the reader. */
export const toMediaItemView = (m: Media): MediaItem =>
  MediaItem.parse({ id: m.id, kind: m.kind, url: `/media/${m.id}` });
