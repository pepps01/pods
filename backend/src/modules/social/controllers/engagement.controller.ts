import { Controller, Delete, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import type { BookmarkResponse, Engagement, LikeResponse } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor, MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { EngagementService } from '../services/engagement.service';
import { toEngagementView } from '../views/social.view';

/** Counts for anyone; liked/bookmarked state when signed in. */
@Controller('stories')
@OptionalAuth()
export class EngagementReadController {
  constructor(private readonly engagement: EngagementService) {}

  @Get(':id/engagement')
  async get(@Param('id', ParseUUIDPipe) id: string, @MaybeActor() actor: Actor | null): Promise<Engagement> {
    return toEngagementView(await this.engagement.get(actor, id));
  }
}

/** Likes and bookmarks. Repeating a call is harmless. */
@Controller('stories')
@Auth()
export class EngagementController {
  constructor(private readonly engagement: EngagementService) {}

  @Post(':id/like')
  like(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<LikeResponse> {
    return this.engagement.like(actor, id);
  }

  @Delete(':id/like')
  unlike(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<LikeResponse> {
    return this.engagement.unlike(actor, id);
  }

  @Post(':id/bookmark')
  bookmark(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<BookmarkResponse> {
    return this.engagement.bookmark(actor, id);
  }

  @Delete(':id/bookmark')
  unbookmark(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<BookmarkResponse> {
    return this.engagement.unbookmark(actor, id);
  }
}
