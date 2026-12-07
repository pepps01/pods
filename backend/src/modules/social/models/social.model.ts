/** Domain models for likes, bookmarks, comments, notifications and reports. */

export interface CommentAuthor {
  id: string;
  username: string;
  displayName: string;
}

export interface CommentRecord {
  id: string;
  storyId: string;
  userId: string;
  parentId: string | null;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
  author: CommentAuthor | null;
}

export interface NewComment {
  storyId: string;
  userId: string;
  parentId: string | null;
  body: string;
}

export interface Saved {
  storyId: string;
  createdAt: Date;
}

export type NotificationType =
  | 'story.published'
  | 'story.liked'
  | 'story.commented'
  | 'comment.replied'
  | 'user.followed'
  | 'story.hidden'
  | 'story.restored'
  | 'comment.removed'
  | 'story.unlocked'
  | 'tip.received'
  | 'withdrawal.paid'
  | 'withdrawal.failed';

export interface NewNotification {
  userId: string;
  type: NotificationType;
  actorId: string | null;
  storyId: string | null;
  commentId: string | null;
  reason?: string;
  /** Unlock or tip amount, kobo as a string. */
  amountMinor?: string;
  message?: string;
}

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  actor: CommentAuthor | null;
  story: { id: string; slug: string | null; title: string; coverColor: string } | null;
  comment: { id: string; body: string } | null;
  reason: string | null;
  amountMinor: string | null;
  message: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export type ReportTarget = 'story' | 'comment' | 'user';
export type ReportReason = 'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'copyright' | 'other';
export type ReportStatus = 'open' | 'actioned' | 'dismissed';
export type ModerationActionKind = 'hide' | 'restore' | 'remove_comment' | 'dismiss';

export interface NewReport {
  reporterId: string;
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  details: string | null;
}

/** Reports about one thing, summarised for the moderation queue. */
export interface ReportGroup {
  targetType: ReportTarget;
  targetId: string;
  reportCount: number;
  reasons: { reason: ReportReason; count: number }[];
  details: string[];
  firstAt: Date;
  lastAt: Date;
}

const EXCERPT_CHARS = 140;
/** Short preview of a comment for notifications and the report queue. */
export const commentExcerpt = (s: string) => (s.length > EXCERPT_CHARS ? `${s.slice(0, EXCERPT_CHARS - 1).trimEnd()}…` : s);
