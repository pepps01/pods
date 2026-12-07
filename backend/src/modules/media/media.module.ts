import { Module } from '@nestjs/common';
import { MediaController } from './controllers/media.controller';
import { MEDIA_REPOSITORY } from './repositories/media.repository';
import { DrizzleMediaRepository } from './repositories/media.repository.drizzle';
import { MediaService } from './services/media.service';

/** Image uploads: avatars, story covers and segment images. */
@Module({
  controllers: [MediaController],
  providers: [MediaService, { provide: MEDIA_REPOSITORY, useClass: DrizzleMediaRepository }],
  exports: [MediaService],
})
export class MediaModule {}
