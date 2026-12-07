import { Module } from '@nestjs/common';
import { StoriesModule } from '../stories/stories.module';
import { AnalyticsController } from './controllers/analytics.controller';
import { ANALYTICS_REPOSITORY } from './repositories/analytics.repository';
import { DrizzleAnalyticsRepository } from './repositories/analytics.repository.drizzle';
import { AnalyticsService } from './services/analytics.service';

/** Reader events and creator story stats (M9). */
@Module({
  imports: [StoriesModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, { provide: ANALYTICS_REPOSITORY, useClass: DrizzleAnalyticsRepository }],
})
export class AnalyticsModule {}
