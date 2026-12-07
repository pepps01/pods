import type { Tx } from '../../../platform/db/tx';
import type { Media, NewMedia } from '../models/media.model';

export const MEDIA_REPOSITORY = Symbol('MediaRepository');

export interface MediaRepository {
  create(input: NewMedia, tx?: Tx): Promise<Media>;
  findById(id: string, tx?: Tx): Promise<Media | null>;
  findMany(ids: string[], tx?: Tx): Promise<Media[]>;
  markReady(id: string, tx?: Tx): Promise<void>;
}
