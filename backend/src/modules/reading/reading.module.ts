import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { PaymentsModule } from '../payments/payments.module';
import { SocialModule } from '../social/social.module';
import { StoriesModule } from '../stories/stories.module';
import { FeedController } from './controllers/feed.controller';
import { ProgressController } from './controllers/progress.controller';
import { ReaderController } from './controllers/reader.controller';
import { READING_REPOSITORY } from './repositories/reading.repository';
import { DrizzleReadingRepository } from './repositories/reading.repository.drizzle';
import { ReaderService } from './services/reader.service';

/** The story reader, reading progress and the latest-stories feed (M3). */
@Module({
  imports: [StoriesModule, SocialModule, PaymentsModule, MediaModule],
  controllers: [ReaderController, FeedController, ProgressController],
  providers: [ReaderService, { provide: READING_REPOSITORY, useClass: DrizzleReadingRepository }],
})
export class ReadingModule {}
