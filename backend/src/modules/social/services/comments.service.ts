import { Inject, Injectable, Logger } from '@nestjs/common';
import { isAdmin, type Actor } from '../../../platform/auth/actor';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import { MqService } from '../../../platform/mq/mq.service';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import type { Story } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { canReadStory } from '../../stories/services/story-access';
import type { CommentRecord } from '../models/social.model';
import { COMMENTS_REPOSITORY, type CommentsRepository } from '../repositories/comments.repository';

export const COMMENT_PAGE = 20;

export interface CommentView {
  comment: CommentRecord;
  canDelete: boolean;
  isWriter: boolean;
  replies: { comment: CommentRecord; canDelete: boolean; isWriter: boolean }[];
}

/** Comments with one level of replies (PRD Phase 2). */
@Injectable()
export class CommentsService {
  private readonly log = new Logger(CommentsService.name);

  constructor(
    @Inject(COMMENTS_REPOSITORY) private readonly comments: CommentsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly mq: MqService,
    private readonly limiter: RateLimiter,
  ) {}

  private async readable(actor: Actor | null, storyId: string): Promise<Story> {
    const story = await this.stories.findById(storyId);
    if (!story || !canReadStory(actor, story)) throw new NotFoundError('story');
    return story;
  }

  private canDelete(actor: Actor | null, c: CommentRecord, story: Story) {
    return !!actor && !c.deletedAt && (actor.id === c.userId || actor.id === story.creatorId || isAdmin(actor));
  }

  private view(actor: Actor | null, story: Story, c: CommentRecord, replies: CommentRecord[] = []): CommentView {
    const one = (x: CommentRecord) => ({ comment: x, canDelete: this.canDelete(actor, x, story), isWriter: x.userId === story.creatorId });
    return { ...one(c), replies: replies.map(one) };
  }

  async list(actor: Actor | null, storyId: string, cursor: string | undefined): Promise<{ items: CommentView[]; nextCursor: string | null }> {
    const story = await this.readable(actor, storyId);
    const rows = await this.comments.listTopLevel(storyId, decodeKeyset(cursor), COMMENT_PAGE + 1);
    const page = rows.slice(0, COMMENT_PAGE);
    const replies = await this.comments.replies(page.map((c) => c.id));
    const items = page
      .map((c) => this.view(actor, story, c, replies.filter((r) => r.parentId === c.id)))
      // A removed comment with no replies left has nothing worth showing.
      .filter((v) => !v.comment.deletedAt || v.replies.some((r) => !r.comment.deletedAt));
    const last = page[page.length - 1];
    return { items, nextCursor: rows.length > COMMENT_PAGE && last ? encodeKeyset(last.createdAt, last.id) : null };
  }

  private async write(actor: Actor, story: Story, parentId: string | null, body: string): Promise<CommentView> {
    if (story.status !== 'published') throw new ValidationError({ body: ['Comments open once the story is published'] });
    await this.limiter.consume(`comment:user:${actor.id}`, 10, 60, 'You are commenting very fast. Wait a minute and try again.');
    const created = await this.comments.create({ storyId: story.id, userId: actor.id, parentId, body });
    if (!this.mq.publish('comment.created', { commentId: created.id })) {
      this.log.warn(`comment.created ${created.id} not sent: broker unavailable`);
    }
    return this.view(actor, story, created);
  }

  async create(actor: Actor, storyId: string, body: string): Promise<CommentView> {
    return this.write(actor, await this.readable(actor, storyId), null, body);
  }

  /** Replying to a reply joins the same thread (replies are one level deep). */
  async reply(actor: Actor, commentId: string, body: string): Promise<CommentView> {
    const parent = await this.comments.findById(commentId);
    if (!parent || parent.deletedAt) throw new NotFoundError('comment');
    const story = await this.readable(actor, parent.storyId);
    return this.write(actor, story, parent.parentId ?? parent.id, body);
  }

  async remove(actor: Actor, commentId: string): Promise<void> {
    const c = await this.comments.findById(commentId);
    if (!c) throw new NotFoundError('comment');
    const story = await this.readable(actor, c.storyId);
    if (c.deletedAt) return;
    if (!this.canDelete(actor, c, story)) throw new ForbiddenError('You can only remove your own comments');
    await this.comments.remove(commentId, actor.id);
  }
}
