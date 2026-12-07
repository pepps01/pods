import type { Tx } from '../../../platform/db/tx';
import type { CommentRecord, NewComment } from '../models/social.model';

export const COMMENTS_REPOSITORY = Symbol('CommentsRepository');

/** Comments and one level of replies. Changes keep stories.comments_count in step. */
export interface CommentsRepository {
  create(input: NewComment, tx?: Tx): Promise<CommentRecord>;
  findById(id: string, tx?: Tx): Promise<CommentRecord | null>;
  /** Top-level comments, newest first (keyset on created_at, id). */
  listTopLevel(storyId: string, after: { at: Date; id: string } | undefined, limit: number, tx?: Tx): Promise<CommentRecord[]>;
  /** Replies to these comments, oldest first. */
  replies(parentIds: string[], tx?: Tx): Promise<CommentRecord[]>;
  /** Soft delete; false if it was already removed. */
  remove(id: string, by: string, tx?: Tx): Promise<boolean>;
}
