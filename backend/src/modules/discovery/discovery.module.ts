import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module';
import { StoriesModule } from '../stories/stories.module';
import { ExploreController, FeedsController } from './controllers/discovery.controller';
import { FollowController, UsersController } from './controllers/users.controller';
import { CURATION_REPOSITORY } from './repositories/curation.repository';
import { DrizzleCurationRepository } from './repositories/curation.repository.drizzle';
import { DISCOVERY_REPOSITORY } from './repositories/discovery.repository';
import { DrizzleDiscoveryRepository } from './repositories/discovery.repository.drizzle';
import { FOLLOWS_REPOSITORY } from './repositories/follows.repository';
import { DrizzleFollowsRepository } from './repositories/follows.repository.drizzle';
import { CurationService } from './services/curation.service';
import { FeedsService } from './services/feeds.service';
import { SocialService } from './services/social.service';
import { TrendingService } from './services/trending.service';

/** Following, profiles, feeds, rings, search, Explore and curation (M4). */
@Module({
  imports: [StoriesModule, CategoriesModule],
  controllers: [UsersController, FollowController, FeedsController, ExploreController],
  providers: [
    SocialService,
    FeedsService,
    CurationService,
    TrendingService,
    { provide: DISCOVERY_REPOSITORY, useClass: DrizzleDiscoveryRepository },
    { provide: CURATION_REPOSITORY, useClass: DrizzleCurationRepository },
    { provide: FOLLOWS_REPOSITORY, useClass: DrizzleFollowsRepository },
  ],
  exports: [CurationService, TrendingService],
})
export class DiscoveryModule {}
