import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { FeedQuery, NotificationsRead, type NotificationList, type UnreadCount } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { NotificationsService } from '../services/notifications.service';
import { toNotificationListView } from '../views/social.view';

@Controller('notifications')
@Auth()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(@Query(new ZodPipe(FeedQuery)) q: FeedQuery, @CurrentActor() actor: Actor): Promise<NotificationList> {
    return toNotificationListView(await this.notifications.list(actor, q.cursor));
  }

  /** Cheap enough to poll for the bell badge. */
  @Get('unread-count')
  async unread(@CurrentActor() actor: Actor): Promise<UnreadCount> {
    return { count: await this.notifications.unreadCount(actor) };
  }

  @Post('read')
  @HttpCode(204)
  async read(@Body(new ZodPipe(NotificationsRead)) body: NotificationsRead, @CurrentActor() actor: Actor): Promise<void> {
    await this.notifications.markRead(actor, body.ids);
  }
}
