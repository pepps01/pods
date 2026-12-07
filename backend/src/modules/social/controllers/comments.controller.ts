import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CommentCreate, FeedQuery, type Comment, type CommentList } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor, MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { CommentsService } from '../services/comments.service';
import { toCommentListView, toCommentView } from '../views/social.view';

/** Anyone who can read the story can read its comments. */
@Controller('stories')
@OptionalAuth()
export class CommentsReadController {
  constructor(private readonly comments: CommentsService) {}

  @Get(':id/comments')
  async list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodPipe(FeedQuery)) q: FeedQuery,
    @MaybeActor() actor: Actor | null,
  ): Promise<CommentList> {
    return toCommentListView(await this.comments.list(actor, id, q.cursor));
  }
}

@Controller()
@Auth()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post('stories/:id/comments')
  async create(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CommentCreate)) body: CommentCreate,
    @CurrentActor() actor: Actor,
  ): Promise<Comment> {
    return toCommentView(await this.comments.create(actor, id, body.body));
  }

  @Post('comments/:id/replies')
  async reply(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CommentCreate)) body: CommentCreate,
    @CurrentActor() actor: Actor,
  ): Promise<Comment> {
    return toCommentView(await this.comments.reply(actor, id, body.body));
  }

  @Delete('comments/:id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<void> {
    await this.comments.remove(actor, id);
  }
}
