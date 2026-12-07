import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import type { NewNotification, NotificationRecord } from '../models/social.model';
import { COMMENTS_REPOSITORY, type CommentsRepository } from '../repositories/comments.repository';
import { NOTIFICATIONS_REPOSITORY, type NotificationsRepository } from '../repositories/notifications.repository';
import { PushService } from './push.service';

export const NOTIFICATION_PAGE = 30;
/** Routing keys the worker's notification consumer listens to. */
export const NOTIFICATION_EVENTS = ['story.published', 'story.liked', 'comment.created', 'user.followed', 'moderation.#', 'payment.succeeded', 'withdrawal.#'];

const str = (v: unknown) => (typeof v === 'string' && v.length <= 600 ? v : undefined);

/**
 * In-app notifications. The API publishes events; the worker turns them into rows here,
 * so a story by a writer with many followers never slows the publish request.
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY) private readonly notifications: NotificationsRepository,
    @Inject(COMMENTS_REPOSITORY) private readonly comments: CommentsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly push: PushService,
  ) {}

  /** Saves the in-app notification, then pushes it to the person's phones. */
  private async deliver(n: NewNotification): Promise<void> {
    await this.notifications.create(n);
    await this.push.notify(n);
  }

  private async deliverOnce(n: NewNotification, withinHours: number): Promise<void> {
    if (await this.notifications.createOnce(n, withinHours)) await this.push.notify(n);
  }

  async list(actor: Actor, cursor: string | undefined): Promise<{ items: NotificationRecord[]; nextCursor: string | null; unreadCount: number }> {
    const rows = await this.notifications.list(actor.id, decodeKeyset(cursor), NOTIFICATION_PAGE + 1);
    const items = rows.slice(0, NOTIFICATION_PAGE);
    const last = items[items.length - 1];
    return {
      items,
      nextCursor: rows.length > NOTIFICATION_PAGE && last ? encodeKeyset(last.createdAt, last.id) : null,
      unreadCount: await this.notifications.unreadCount(actor.id),
    };
  }

  unreadCount(actor: Actor) {
    return this.notifications.unreadCount(actor.id);
  }

  markRead(actor: Actor, ids?: string[]) {
    return this.notifications.markRead(actor.id, ids);
  }

  /** Worker entry point. Unknown or malformed events are logged and dropped. */
  async handle(key: string, payload: unknown): Promise<void> {
    const p = (payload ?? {}) as Record<string, unknown>;
    switch (key) {
      case 'story.published': {
        const storyId = str(p.storyId);
        const creatorId = str(p.creatorId);
        if (!storyId || !creatorId) break;
        const sent = await this.notifications.fanOutToFollowers(creatorId, storyId);
        if (sent) this.log.log({ storyId, sent }, 'new story fanned out to followers');
        return;
      }
      case 'story.liked': {
        const [actorId, storyId, creatorId] = [str(p.actorId), str(p.storyId), str(p.creatorId)];
        if (!actorId || !storyId || !creatorId || actorId === creatorId) break;
        await this.deliverOnce({ userId: creatorId, type: 'story.liked', actorId, storyId, commentId: null }, 24);
        return;
      }
      case 'user.followed': {
        const [followerId, creatorId] = [str(p.followerId), str(p.creatorId)];
        if (!followerId || !creatorId) break;
        await this.deliverOnce(
          { userId: creatorId, type: 'user.followed', actorId: followerId, storyId: null, commentId: null },
          24 * 30,
        );
        return;
      }
      case 'comment.created': {
        const id = str(p.commentId);
        const c = id ? await this.comments.findById(id) : null;
        if (!c || c.deletedAt) return;
        const story = await this.stories.findById(c.storyId);
        if (!story) return;
        const notify = new Set<string>();
        if (c.parentId) {
          const parent = await this.comments.findById(c.parentId);
          if (parent && parent.userId !== c.userId) {
            await this.deliver({ userId: parent.userId, type: 'comment.replied', actorId: c.userId, storyId: story.id, commentId: c.id });
            notify.add(parent.userId);
          }
        }
        if (story.creatorId !== c.userId && !notify.has(story.creatorId)) {
          await this.deliver({ userId: story.creatorId, type: 'story.commented', actorId: c.userId, storyId: story.id, commentId: c.id });
        }
        return;
      }
      case 'moderation.story': {
        const [storyId, creatorId, action, reason] = [str(p.storyId), str(p.creatorId), str(p.action), str(p.reason)];
        if (!storyId || !creatorId || (action !== 'hide' && action !== 'restore')) break;
        await this.deliver({
          userId: creatorId,
          type: action === 'hide' ? 'story.hidden' : 'story.restored',
          actorId: null,
          storyId,
          commentId: null,
          reason,
        });
        return;
      }
      case 'payment.succeeded': {
        const [kind, payerId, creatorId, storyId, amountMinor] = [str(p.kind), str(p.payerId), str(p.creatorId), str(p.storyId), str(p.amountMinor)];
        if (!payerId || !creatorId || !amountMinor || (kind !== 'purchase' && kind !== 'tip')) break;
        await this.deliver({
          userId: creatorId,
          type: kind === 'purchase' ? 'story.unlocked' : 'tip.received',
          actorId: payerId,
          storyId: storyId ?? null,
          commentId: null,
          amountMinor,
          message: str(p.message),
        });
        return;
      }
      case 'withdrawal.paid':
      case 'withdrawal.failed': {
        const [creatorId, amountMinor] = [str(p.creatorId), str(p.amountMinor)];
        if (!creatorId || !amountMinor) break;
        await this.deliver({
          userId: creatorId,
          type: key,
          actorId: null,
          storyId: null,
          commentId: null,
          amountMinor,
          reason: key === 'withdrawal.failed' ? str(p.reason) : undefined,
        });
        return;
      }
      case 'moderation.comment': {
        const [commentId, authorId, storyId, reason] = [str(p.commentId), str(p.authorId), str(p.storyId), str(p.reason)];
        if (!commentId || !authorId) break;
        await this.deliver({ userId: authorId, type: 'comment.removed', actorId: null, storyId: storyId ?? null, commentId, reason });
        return;
      }
    }
    this.log.warn({ key }, 'notification event ignored');
  }
}
