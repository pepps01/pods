import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  FeedQuery,
  SearchQuery,
  type ExploreResponse,
  type RingList,
  type SearchResponse,
  type StoryCardList,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { UnauthorizedError } from '../../../platform/http/app-error';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { FeedsService } from '../services/feeds.service';
import { toExploreView, toRingListView, toSearchView, toStoryListView } from '../views/discovery.view';

const signedIn = (actor: Actor | null): Actor => {
  if (!actor) throw new UnauthorizedError('Sign in to see stories from writers you follow');
  return actor;
};

/** Home feeds and rings. `latest` lives with the reader module. */
@Controller('feed')
@OptionalAuth()
export class FeedsController {
  constructor(private readonly feeds: FeedsService) {}

  @Get('following')
  async following(@Query(new ZodPipe(FeedQuery)) q: FeedQuery, @MaybeActor() actor: Actor | null): Promise<StoryCardList> {
    return toStoryListView(await this.feeds.following(signedIn(actor), q.cursor, q.limit));
  }

  @Get('for-you')
  async forYou(@Query(new ZodPipe(FeedQuery)) q: FeedQuery, @MaybeActor() actor: Actor | null): Promise<StoryCardList> {
    return toStoryListView(await this.feeds.forYou(actor, q.cursor, q.limit));
  }

  @Get('trending')
  async trending(@Query(new ZodPipe(FeedQuery)) q: FeedQuery): Promise<StoryCardList> {
    return toStoryListView(await this.feeds.trending(q.cursor, q.limit));
  }

  @Get('rings')
  async rings(@MaybeActor() actor: Actor | null): Promise<RingList> {
    return toRingListView(await this.feeds.rings(signedIn(actor)));
  }
}

/** Search, Explore and category pages: public. */
@Controller()
export class ExploreController {
  constructor(private readonly feeds: FeedsService) {}

  @Get('search')
  async search(@Query(new ZodPipe(SearchQuery)) q: SearchQuery): Promise<SearchResponse> {
    return toSearchView(q.type, await this.feeds.search(q.q, q.type, q.cursor, q.limit));
  }

  @Get('explore')
  async explore(): Promise<ExploreResponse> {
    return toExploreView(await this.feeds.explore());
  }

  @Get('categories/:slug/stories')
  async category(@Param('slug') slug: string, @Query(new ZodPipe(FeedQuery)) q: FeedQuery): Promise<StoryCardList> {
    return toStoryListView(await this.feeds.category(slug, q.cursor, q.limit));
  }
}
