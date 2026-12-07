import { Module } from '@nestjs/common';
import { AdminModule } from './modules/admin/admin.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { MediaModule } from './modules/media/media.module';
import { HealthModule } from './modules/health/health.module';
import { DiscoveryModule } from './modules/discovery/discovery.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ReadingModule } from './modules/reading/reading.module';
import { SocialModule } from './modules/social/social.module';
import { StoriesModule } from './modules/stories/stories.module';
import { UsersModule } from './modules/users/users.module';
import { PlatformModule } from './platform/platform.module';

/** HTTP API. Each milestone adds its domain modules here. */
@Module({
  imports: [PlatformModule, HealthModule, CategoriesModule, UsersModule, AuthModule, StoriesModule, ReadingModule, DiscoveryModule, SocialModule, PaymentsModule, MediaModule, AnalyticsModule, AdminModule],
})
export class AppModule {}
