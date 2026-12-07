import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ReaderSegmentsQuery,
  RelatedQuery,
  type ReaderSegmentPage,
  type ReaderStory,
  type StoryCardList,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { ReaderService } from '../services/reader.service';
import { toReaderStoryView, toSegmentPageView, toStoryCardListView } from '../views/reader.view';

/** Public reading. Signed-in callers also get their saved position. */
@Controller('stories')
@OptionalAuth()
export class ReaderController {
  constructor(private readonly reader: ReaderService) {}

  /** `ref` is the story id or its share slug. */
  @Get(':ref')
  async story(@Param('ref') ref: string, @MaybeActor() actor: Actor | null): Promise<ReaderStory> {
    return toReaderStoryView(await this.reader.open(actor, ref));
  }

  @Get(':id/segments')
  async segments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(ReaderSegmentsQuery)) q: ReaderSegmentsQuery,
    @MaybeActor() actor: Actor | null,
  ): Promise<ReaderSegmentPage> {
    return toSegmentPageView(await this.reader.segmentWindow(actor, id, q.from, q.limit));
  }

  @Get(':id/related')
  async related(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(RelatedQuery)) q: RelatedQuery,
    @MaybeActor() actor: Actor | null,
  ): Promise<StoryCardList> {
    return toStoryCardListView({ items: await this.reader.related(actor, id, q.limit), nextCursor: null });
  }
}
