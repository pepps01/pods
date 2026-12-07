import type { Tx } from '../../../platform/db/tx';
import type { HistoryFilter, ProgressWrite, ReadingRecord } from '../models/reading.model';

export const READING_REPOSITORY = Symbol('ReadingRepository');

export interface ReadingRepository {
  find(userId: string, storyId: string, tx?: Tx): Promise<ReadingRecord | null>;
  /** One row per (user, story); the latest write wins, completed_at is never cleared. */
  /** `created` is true the first time this reader opens the story. */
  upsert(write: ProgressWrite, tx?: Tx): Promise<{ record: ReadingRecord; created: boolean }>;
  /** Most recently read first. */
  list(filter: HistoryFilter, tx?: Tx): Promise<ReadingRecord[]>;
}
