import {
  AdminReportList,
  CommentList,
  Comment as CommentDto,
  CommentReply,
  Engagement,
  NotificationList,
  type AdminReportGroup,
} from '@pods/contracts';
import { commentExcerpt as excerpt, type CommentRecord, type NotificationRecord } from '../models/social.model';
import type { CommentView } from '../services/comments.service';
import type { EngagementState } from '../services/engagement.service';


export const toEngagementView = (e: EngagementState): Engagement => Engagement.parse(e);

const replyFields = (v: { comment: CommentRecord; canDelete: boolean; isWriter: boolean }): CommentReply => {
  const removed = !!v.comment.deletedAt;
  return {
    id: v.comment.id,
    body: removed ? null : v.comment.body,
    author: removed ? null : v.comment.author,
    removed,
    canDelete: v.canDelete,
    isWriter: !removed && v.isWriter,
    createdAt: v.comment.createdAt.toISOString(),
  };
};

export const toCommentView = (v: CommentView): CommentDto =>
  CommentDto.parse({ ...replyFields(v), replies: v.replies.map(replyFields) });

export const toCommentListView = (page: { items: CommentView[]; nextCursor: string | null }): CommentList =>
  CommentList.parse({ items: page.items.map((v) => ({ ...replyFields(v), replies: v.replies.map(replyFields) })), nextCursor: page.nextCursor });

export const toNotificationListView = (page: { items: NotificationRecord[]; nextCursor: string | null; unreadCount: number }): NotificationList =>
  NotificationList.parse({
    items: page.items.map((n) => ({
      id: n.id,
      type: n.type,
      actor: n.actor,
      story: n.story,
      comment: n.comment ? { id: n.comment.id, excerpt: excerpt(n.comment.body) } : null,
      reason: n.reason,
      amountMinor: n.amountMinor,
      message: n.message,
      read: !!n.readAt,
      createdAt: n.createdAt.toISOString(),
    })),
    nextCursor: page.nextCursor,
    unreadCount: page.unreadCount,
  });

export const toAdminReportListView = (items: AdminReportGroup[], nextCursor: string | null): AdminReportList =>
  AdminReportList.parse({ items, nextCursor });

