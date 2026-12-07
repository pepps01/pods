import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CategoriesModule } from '../categories/categories.module';
import { DiscoveryModule } from '../discovery/discovery.module';
import { HealthModule } from '../health/health.module';
import { PaymentsModule } from '../payments/payments.module';
import { SocialModule } from '../social/social.module';
import { StoriesModule } from '../stories/stories.module';
import { UsersModule } from '../users/users.module';
import { AdminCategoriesController } from './controllers/admin-categories.controller';
import { AdminCollectionsController, AdminFeaturedController } from './controllers/admin-curation.controller';
import { AdminModerationController } from './controllers/admin-moderation.controller';
import { AdminOverviewController } from './controllers/admin-overview.controller';
import { AdminPaymentsController } from './controllers/admin-payments.controller';
import { AdminStoriesController } from './controllers/admin-stories.controller';
import { AdminUsersController } from './controllers/admin-users.controller';
import { AUDIT_LOG_REPOSITORY } from './repositories/audit-log.repository';
import { DrizzleAuditLogRepository } from './repositories/audit-log.repository.drizzle';
import { AdminCategoriesService } from './services/admin-categories.service';
import { AdminCurationService } from './services/admin-curation.service';
import { AdminMetricsService } from './services/admin-metrics.service';
import { AdminModerationService } from './services/admin-moderation.service';
import { AdminPaymentsService } from './services/admin-payments.service';
import { AdminUsersService } from './services/admin-users.service';
import { AuditService } from './services/audit.service';

/** Admin back office: every route requires the `admin` role; every change is audited. */
@Module({
  imports: [UsersModule, AuthModule, CategoriesModule, HealthModule, StoriesModule, DiscoveryModule, SocialModule, PaymentsModule],
  controllers: [AdminOverviewController, AdminUsersController, AdminCategoriesController, AdminStoriesController, AdminFeaturedController, AdminCollectionsController, AdminModerationController, AdminPaymentsController],
  providers: [
    AuditService,
    AdminUsersService,
    AdminCategoriesService,
    AdminCurationService,
    AdminMetricsService,
    AdminModerationService,
    AdminPaymentsService,
    { provide: AUDIT_LOG_REPOSITORY, useClass: DrizzleAuditLogRepository },
  ],
  exports: [AuditService],
})
export class AdminModule {}
