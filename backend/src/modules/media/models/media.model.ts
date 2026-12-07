export type MediaKind = 'avatar' | 'cover' | 'segment';
export type MediaStatus = 'pending' | 'ready';

export interface Media {
  id: string;
  ownerId: string;
  kind: MediaKind;
  key: string;
  mime: string;
  bytes: number;
  status: MediaStatus;
  createdAt: Date;
}

export type NewMedia = Pick<Media, 'id' | 'ownerId' | 'kind' | 'key' | 'mime' | 'bytes'>;

/** Avatars and covers are public; segment images can sit behind the paywall, so they are private. */
export const visibilityOf = (kind: MediaKind): 'public' | 'private' => (kind === 'segment' ? 'private' : 'public');

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** `cover/2026/12/<id>.jpg`. The id makes keys unguessable and unique. */
export const mediaKey = (kind: MediaKind, id: string, mime: string, now: Date) =>
  `${kind}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${id}.${EXT[mime] ?? 'bin'}`;
