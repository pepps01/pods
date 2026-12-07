import { Module } from '@nestjs/common';
import { CategoriesModule } from '../categories/categories.module';
import { MediaModule } from '../media/media.module';
import { StoriesController } from './controllers/stories.controller';
import { StudioController } from './controllers/studio.controller';
import { SEGMENTS_REPOSITORY } from './repositories/segments.repository';
import { DrizzleSegmentsRepository } from './repositories/segments.repository.drizzle';
import { STORIES_REPOSITORY } from './repositories/stories.repository';
import { DrizzleStoriesRepository } from './repositories/stories.repository.drizzle';
import { StoriesService } from './services/stories.service';

/** Writing, publishing and scheduling stories (M2). The worker reuses StoriesService. */
@Module({
  imports: [CategoriesModule, MediaModule],
  controllers: [StudioController, StoriesController],
  providers: [
    StoriesService,
    { provide: STORIES_REPOSITORY, useClass: DrizzleStoriesRepository },
    { provide: SEGMENTS_REPOSITORY, useClass: DrizzleSegmentsRepository },
  ],
  // The reader (M3) reads stories through the same repositories.
  exports: [StoriesService, STORIES_REPOSITORY, SEGMENTS_REPOSITORY],
})
export class StoriesModule {}
