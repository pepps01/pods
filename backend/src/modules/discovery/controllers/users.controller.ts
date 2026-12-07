import { Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { FeedQuery, type FollowResponse, type PublicProfile, type StoryCardList } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor, MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { SocialService } from '../services/social.service';
import { toProfileView, toStoryListView } from '../views/discovery.view';

/** Public profiles. */
@Controller('users')
@OptionalAuth()
export class UsersController {
  constructor(private readonly social: SocialService) {}

  @Get(':username')
  async profile(@Param('username') username: string, @MaybeActor() actor: Actor | null): Promise<PublicProfile> {
    return toProfileView(await this.social.profile(actor, username));
  }

  @Get(':username/stories')
  async stories(@Param('username') username: string, @Query(new ZodPipe(FeedQuery)) q: FeedQuery): Promise<StoryCardList> {
    return toStoryListView(await this.social.storiesBy(username, q.cursor, q.limit));
  }
}

/** Following needs a signed-in reader. Both calls are idempotent. */
@Controller('users')
@Auth()
export class FollowController {
  constructor(private readonly social: SocialService) {}

  @Post(':id/follow')
  async follow(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<FollowResponse> {
    return this.social.follow(actor, id);
  }

  @Delete(':id/follow')
  async unfollow(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<FollowResponse> {
    return this.social.unfollow(actor, id);
  }
}
