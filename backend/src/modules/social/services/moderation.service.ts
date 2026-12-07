import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import type { Tx } from '../../../platform/db/tx';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import type { Story } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import type { CommentRecord, ModerationActionKind, ReportStatus, ReportTarget } from '../models/social.model';
import { COMMENTS_REPOSITORY, type CommentsRepository } from '../repositories/comments.repository';
import { REPORTS_REPOSITORY, type ReportsRepository } from '../repositories/reports.repository';

export interface ModerationInput {
  targetType: ReportTarget;
  targetId: string;
  action: ModerationActionKind;
  reason: string;
}

export interface ModerationOutcome {
  resolvedReports: number;
  before: unknown;
  after: unknown;
  /** Published by the caller once the transaction commits. */
  event: { key: string; payload: Record<string, unknown> } | null;
}

/**
 * Moderation decisions: hide/restore a story, remove a comment, or dismiss the reports.
 * Runs inside the caller's transaction; the admin layer audits and publishes the event.
 */
@Injectable()
export class ModerationService {
  constructor(
    @Inject(REPORTS_REPOSITORY) private readonly reports: ReportsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(COMMENTS_REPOSITORY) private readonly comments: CommentsRepository,
  ) {}

  groups(status: ReportStatus, offset: number, limit: number) {
    return this.reports.groups(status, offset, limit);
  }

  private async story(id: string, tx: Tx): Promise<Story> {
    const s = await this.stories.findById(id, tx);
    if (!s) throw new NotFoundError('story');
    return s;
  }

  private async comment(id: string, tx: Tx): Promise<CommentRecord> {
    const c = await this.comments.findById(id, tx);
    if (!c) throw new NotFoundError('comment');
    return c;
  }

  async act(actor: Actor, input: ModerationInput, tx: Tx): Promise<ModerationOutcome> {
    const { targetType, targetId, action, reason } = input;
    let before: unknown = null;
    let after: unknown = null;
    let event: ModerationOutcome['event'] = null;

    if (action === 'hide' || action === 'restore') {
      if (targetType !== 'story') throw new ValidationError({ action: ['Only stories can be hidden or restored'] });
      const s = await this.story(targetId, tx);
      before = { status: s.status };
      if (action === 'hide') {
        if (s.status === 'hidden') throw new ValidationError({ action: ['This story is already hidden'] });
        await this.stories.update(s.id, { status: 'hidden' }, tx);
        after = { status: 'hidden' };
      } else {
        if (s.status !== 'hidden') throw new ValidationError({ action: ['Only hidden stories can be restored'] });
        // Back to where it was: live if it had been published, otherwise a draft again.
        const status = s.publishedAt ? 'published' : 'draft';
        await this.stories.update(s.id, { status, scheduledAt: null }, tx);
        after = { status };
      }
      await this.stories.touch(s.id, tx);
      event = { key: 'moderation.story', payload: { storyId: s.id, creatorId: s.creatorId, action, reason } };
    } else if (action === 'remove_comment') {
      if (targetType !== 'comment') throw new ValidationError({ action: ['Only comments can be removed'] });
      const c = await this.comment(targetId, tx);
      if (c.deletedAt) throw new ValidationError({ action: ['This comment is already removed'] });
      before = { body: c.body };
      await this.comments.remove(c.id, actor.id, tx);
      after = { removed: true };
      event = { key: 'moderation.comment', payload: { commentId: c.id, authorId: c.userId, storyId: c.storyId, reason } };
    }

    const resolvedReports = await this.reports.resolve(targetType, targetId, action === 'dismiss' ? 'dismissed' : 'actioned', actor.id, tx);
    if (action === 'dismiss' && resolvedReports === 0) throw new ValidationError({ action: ['There are no open reports to dismiss'] });
    await this.reports.recordAction({ adminId: actor.id, targetType, targetId, action, reason }, tx);
    return { resolvedReports, before, after, event };
  }
}
