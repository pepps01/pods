import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AdminReportGroup, ModerationActionCreate, ReportStatus } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { NotFoundError } from '../../../platform/http/app-error';
import { decodeOffset, encodeOffset } from '../../../platform/http/cursor';
import { MqService } from '../../../platform/mq/mq.service';
import { commentExcerpt, type ReportGroup } from '../../social/models/social.model';
import { COMMENTS_REPOSITORY, type CommentsRepository } from '../../social/repositories/comments.repository';
import { ModerationService } from '../../social/services/moderation.service';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { UsersService } from '../../users/services/users.service';
import { AuditService } from './audit.service';

/** The report queue and moderation decisions. Decisions are audited; the writer is notified. */
@Injectable()
export class AdminModerationService {
  private readonly log = new Logger(AdminModerationService.name);

  constructor(
    private readonly moderation: ModerationService,
    private readonly audit: AuditService,
    private readonly users: UsersService,
    private readonly mq: MqService,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    @Inject(COMMENTS_REPOSITORY) private readonly comments: CommentsRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  async queue(status: ReportStatus, cursor: string | undefined, limit: number) {
    const offset = decodeOffset(cursor);
    const groups = await this.moderation.groups(status, offset, limit + 1);
    const items = await Promise.all(groups.slice(0, limit).map((g) => this.describe(g)));
    return { items, nextCursor: groups.length > limit ? encodeOffset(offset + limit) : null };
  }

  /** What the reports are about, so the admin can judge without leaving the queue. */
  private async describe(g: ReportGroup): Promise<AdminReportGroup> {
    const base = {
      targetType: g.targetType,
      targetId: g.targetId,
      reportCount: g.reportCount,
      reasons: g.reasons,
      details: g.details,
      firstAt: g.firstAt.toISOString(),
      lastAt: g.lastAt.toISOString(),
    };
    if (g.targetType === 'story') {
      const s = await this.stories.findWithCreator({ id: g.targetId });
      if (!s) return { ...base, label: 'Deleted story', href: null, targetState: 'deleted', owner: null };
      return { ...base, label: s.title || 'Untitled', href: `/s/${s.slug ?? s.id}`, targetState: s.status, owner: s.creator };
    }
    if (g.targetType === 'comment') {
      const c = await this.comments.findById(g.targetId);
      if (!c) return { ...base, label: 'Deleted comment', href: null, targetState: 'deleted', owner: null };
      const story = await this.stories.findById(c.storyId);
      return {
        ...base,
        label: commentExcerpt(c.body),
        href: story ? `/s/${story.slug ?? story.id}` : null,
        targetState: c.deletedAt ? 'removed' : 'visible',
        owner: c.author,
      };
    }
    const u = await this.users.getById(g.targetId).catch((e: unknown) => {
      if (e instanceof NotFoundError) return null;
      throw e;
    });
    if (!u) return { ...base, label: 'Deleted account', href: null, targetState: 'deleted', owner: null };
    const owner = { id: u.id, username: u.profile.username, displayName: u.profile.displayName };
    return { ...base, label: `@${u.profile.username}`, href: `/u/${u.profile.username}`, targetState: u.status, owner };
  }

  async act(actor: Actor, input: ModerationActionCreate) {
    const outcome = await this.uow.run(async (tx) => {
      const o = await this.moderation.act(actor, input, tx);
      await this.audit.record(
        {
          adminId: actor.id,
          action: `moderation.${input.action}`,
          entity: input.targetType,
          entityId: input.targetId,
          before: o.before,
          reason: input.reason,
          after: { ...(o.after as object | null), resolvedReports: o.resolvedReports },
        },
        tx,
      );
      return o;
    });
    if (outcome.event && !this.mq.publish(outcome.event.key, outcome.event.payload)) {
      this.log.warn(`${outcome.event.key} for ${input.targetId} not sent: broker unavailable`);
    }
    return { action: input.action, resolvedReports: outcome.resolvedReports };
  }
}
