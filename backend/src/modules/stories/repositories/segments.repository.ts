import type { Tx } from '../../../platform/db/tx';
import type { Segment, SegmentDraft } from '../models/segment.model';

export const SEGMENTS_REPOSITORY = Symbol('SegmentsRepository');

export interface SegmentsRepository {
  listByStory(storyId: string, tx?: Tx): Promise<Segment[]>;
  /**
   * Makes the stored segments equal to `drafts`, in order: drafts with an id are updated
   * (keeping the id), drafts without one are inserted, and stored segments not listed are
   * deleted. The caller has checked that every id belongs to the story. Run inside a transaction.
   */
  replaceAll(storyId: string, drafts: SegmentDraft[], tx?: Tx): Promise<Segment[]>;
}
