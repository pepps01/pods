import { z } from 'zod';
import { StoryCreatorRef } from './reading.js';

// ── Likes & bookmarks ───────────────────────────────────────────────────
export const Engagement = z.object({
  likesCount: z.number().int(),
  commentsCount: z.number().int(),
  /** Null for anonymous readers. */
  liked: z.boolean().nullable(),
  bookmarked: z.boolean().nullable(),
});
export type Engagement = z.infer<typeof Engagement>;

export const LikeResponse = z.object({ liked: z.boolean(), likesCount: z.number().int() });
export type LikeResponse = z.infer<typeof LikeResponse>;

export const BookmarkResponse = z.object({ bookmarked: z.boolean() });
export type BookmarkResponse = z.infer<typeof BookmarkResponse>;

// ── Comments ────────────────────────────────────────────────────────────
export const COMMENT_MAX_CHARS = 1000;

export const CommentCreate = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write something first')
    .max(COMMENT_MAX_CHARS, `Comments can be up to ${COMMENT_MAX_CHARS} characters`),
});
export type CommentCreate = z.infer<typeof CommentCreate>;

export const CommentReply = z.object({
  id: z.uuid(),
  /** Null once removed; the slot stays so the thread still reads in order. */
  body: z.string().nullable(),
  author: StoryCreatorRef.nullable(),
  removed: z.boolean(),
  /** The author, the story's writer and admins may remove it. */
  canDelete: z.boolean(),
  isWriter: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type CommentReply = z.infer<typeof CommentReply>;

export const Comment = CommentReply.extend({ replies: z.array(CommentReply) });
export type Comment = z.infer<typeof Comment>;

export const CommentList = z.object({ items: z.array(Comment), nextCursor: z.string().nullable() });
export type CommentList = z.infer<typeof CommentList>;

// ── Notifications ───────────────────────────────────────────────────────
export const NotificationType = z.enum([
  'story.published',
  'story.liked',
  'story.commented',
  'comment.replied',
  'user.followed',
  'story.hidden',
  'story.restored',
  'comment.removed',
  'story.unlocked',
  'tip.received',
  'withdrawal.paid',
  'withdrawal.failed',
]);
export type NotificationType = z.infer<typeof NotificationType>;

export const NotificationItem = z.object({
  id: z.uuid(),
  type: NotificationType,
  actor: StoryCreatorRef.nullable(),
  story: z.object({ id: z.uuid(), slug: z.string().nullable(), title: z.string(), coverColor: z.string() }).nullable(),
  comment: z.object({ id: z.uuid(), excerpt: z.string() }).nullable(),
  /** Moderation reason, shown to the writer. */
  reason: z.string().nullable(),
  /** Unlock or tip amount (minor units), for money notifications. */
  amountMinor: z.string().nullable(),
  /** Tip message. */
  message: z.string().nullable(),
  read: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type NotificationItem = z.infer<typeof NotificationItem>;

export const NotificationList = z.object({
  items: z.array(NotificationItem),
  nextCursor: z.string().nullable(),
  unreadCount: z.number().int(),
});
export type NotificationList = z.infer<typeof NotificationList>;

export const NotificationsRead = z.object({
  /** Omit to mark everything read. */
  ids: z.array(z.uuid()).max(100).optional(),
});
export type NotificationsRead = z.infer<typeof NotificationsRead>;

export const UnreadCount = z.object({ count: z.number().int() });
export type UnreadCount = z.infer<typeof UnreadCount>;

// ── Reports & moderation ────────────────────────────────────────────────
export const ReportTarget = z.enum(['story', 'comment', 'user']);
export type ReportTarget = z.infer<typeof ReportTarget>;

export const ReportReason = z.enum(['spam', 'harassment', 'hate', 'sexual', 'violence', 'copyright', 'other']);
export type ReportReason = z.infer<typeof ReportReason>;

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or scam',
  harassment: 'Bullying or harassment',
  hate: 'Hate speech',
  sexual: 'Sexual content',
  violence: 'Violence or threats',
  copyright: 'Copied without permission',
  other: 'Something else',
};

export const ReportCreate = z.object({
  targetType: ReportTarget,
  targetId: z.uuid(),
  reason: ReportReason,
  details: z.string().trim().max(500).optional(),
});
export type ReportCreate = z.infer<typeof ReportCreate>;

export const ReportAck = z.object({ received: z.literal(true) });
export type ReportAck = z.infer<typeof ReportAck>;

export const ReportStatus = z.enum(['open', 'actioned', 'dismissed']);
export type ReportStatus = z.infer<typeof ReportStatus>;

export const AdminReportQuery = z.object({
  status: ReportStatus.default('open'),
  cursor: z.string().max(20).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type AdminReportQuery = z.infer<typeof AdminReportQuery>;

/** Reports grouped by what they are about, most-reported first. */
export const AdminReportGroup = z.object({
  targetType: ReportTarget,
  targetId: z.uuid(),
  /** Story title, comment text or @username. */
  label: z.string(),
  /** Where to look at it (reader link, profile). */
  href: z.string().nullable(),
  /** Story status, "removed" for comments, account status for users. */
  targetState: z.string(),
  owner: StoryCreatorRef.nullable(),
  reportCount: z.number().int(),
  reasons: z.array(z.object({ reason: ReportReason, count: z.number().int() })),
  details: z.array(z.string()),
  firstAt: z.iso.datetime(),
  lastAt: z.iso.datetime(),
});
export type AdminReportGroup = z.infer<typeof AdminReportGroup>;

export const AdminReportList = z.object({ items: z.array(AdminReportGroup), nextCursor: z.string().nullable() });
export type AdminReportList = z.infer<typeof AdminReportList>;

export const ModerationAction = z.enum(['hide', 'restore', 'remove_comment', 'dismiss']);
export type ModerationAction = z.infer<typeof ModerationAction>;

export const ModerationActionCreate = z.object({
  targetType: ReportTarget,
  targetId: z.uuid(),
  action: ModerationAction,
  /** Shown to the writer for hide/restore, and kept in the audit log. */
  reason: z.string().trim().min(3, 'Give a short reason').max(500),
});
export type ModerationActionCreate = z.infer<typeof ModerationActionCreate>;

export const ModerationResult = z.object({ action: ModerationAction, resolvedReports: z.number().int() });
export type ModerationResult = z.infer<typeof ModerationResult>;
