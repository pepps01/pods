import { Module } from '@nestjs/common';
import { StoriesModule } from '../stories/stories.module';
import { UsersModule } from '../users/users.module';
import { CommentsController, CommentsReadController } from './controllers/comments.controller';
import { EngagementController, EngagementReadController } from './controllers/engagement.controller';
import { NotificationsController } from './controllers/notifications.controller';
import { PushTokensController } from './controllers/push-tokens.controller';
import { ReportsController } from './controllers/reports.controller';
import { COMMENTS_REPOSITORY } from './repositories/comments.repository';
import { DrizzleCommentsRepository } from './repositories/comments.repository.drizzle';
import { ENGAGEMENT_REPOSITORY } from './repositories/engagement.repository';
import { DrizzleEngagementRepository } from './repositories/engagement.repository.drizzle';
import { PUSH_TOKENS_REPOSITORY } from './repositories/push-tokens.repository';
import { DrizzlePushTokensRepository } from './repositories/push-tokens.repository.drizzle';
import { NOTIFICATIONS_REPOSITORY } from './repositories/notifications.repository';
import { DrizzleNotificationsRepository } from './repositories/notifications.repository.drizzle';
import { REPORTS_REPOSITORY } from './repositories/reports.repository';
import { DrizzleReportsRepository } from './repositories/reports.repository.drizzle';
import { CommentsService } from './services/comments.service';
import { EngagementService } from './services/engagement.service';
import { ModerationService } from './services/moderation.service';
import { NotificationsService } from './services/notifications.service';
import { PushService } from './services/push.service';
import { ReportsService } from './services/reports.service';

/** Likes, bookmarks, comments, notifications, reports and moderation (M5). */
@Module({
  imports: [StoriesModule, UsersModule],
  controllers: [
    EngagementReadController,
    EngagementController,
    CommentsReadController,
    CommentsController,
    NotificationsController,
    ReportsController,
    PushTokensController,
  ],
  providers: [
    EngagementService,
    CommentsService,
    NotificationsService,
    ReportsService,
    ModerationService,
    PushService,
    { provide: PUSH_TOKENS_REPOSITORY, useClass: DrizzlePushTokensRepository },
    { provide: ENGAGEMENT_REPOSITORY, useClass: DrizzleEngagementRepository },
    { provide: COMMENTS_REPOSITORY, useClass: DrizzleCommentsRepository },
    { provide: NOTIFICATIONS_REPOSITORY, useClass: DrizzleNotificationsRepository },
    { provide: REPORTS_REPOSITORY, useClass: DrizzleReportsRepository },
  ],
  exports: [ENGAGEMENT_REPOSITORY, COMMENTS_REPOSITORY, NotificationsService, ModerationService],
})
export class SocialModule {}
