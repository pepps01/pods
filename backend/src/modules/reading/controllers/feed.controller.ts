import { Controller, Get, Query } from '@nestjs/common';
import { FeedQuery, type StoryCardList } from '@pods/contracts';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { ReaderService } from '../services/reader.service';
import { toStoryCardListView } from '../views/reader.view';

/** Public feeds. Following / For you / Trending arrive with discovery (M4). */
@Controller('feed')
export class FeedController {
  constructor(private readonly reader: ReaderService) {}

  @Get('latest')
  async latest(@Query(new ZodPipe(FeedQuery)) q: FeedQuery): Promise<StoryCardList> {
    return toStoryCardListView(await this.reader.latest(q.cursor, q.limit));
  }
}
