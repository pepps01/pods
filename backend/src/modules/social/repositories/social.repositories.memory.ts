// In-memory fakes for the social module's service tests.
import { uuidv7 } from 'uuidv7';
import type { InMemoryStoriesRepository } from '../../stories/repositories/stories.repository.memory';
import type {
  CommentAuthor,
  CommentRecord,
  ModerationActionKind,
  NewComment,
  NewNotification,
  NewReport,
  NotificationRecord,
  ReportGroup,
  ReportStatus,
  ReportTarget,
  Saved,
} from '../models/social.model';
import type { CommentsRepository } from './comments.repository';
import type { EngagementRepository } from './engagement.repository';
import type { NotificationsRepository } from './notifications.repository';
import type { ReportsRepository } from './reports.repository';

type After = { at: Date; id: string } | undefined;
const before = (at: Date, id: string, after: After) =>
  !after || at < after.at || (at.getTime() === after.at.getTime() && id < after.id);

/** Monotonic clock so ordering in tests is deterministic. */
let tick = Date.UTC(2026, 0, 1);
export const nextDate = () => new Date((tick += 1000));

export class InMemoryEngagementRepository implements EngagementRepository {
  readonly likes = new Set<string>();
  readonly saves = new Map<string, Saved & { userId: string }>();
  constructor(private readonly stories: InMemoryStoriesRepository) {}
  private k = (u: string, s: string) => `${u}|${s}`;
  private bump(storyId: string, by: number) {
    const r = this.stories.rows.find((x) => x.id === storyId);
    if (r) r.likesCount = Math.max(0, r.likesCount + by);
  }

  async like(u: string, s: string) {
    if (this.likes.has(this.k(u, s))) return false;
    this.likes.add(this.k(u, s));
    this.bump(s, 1);
    return true;
  }
  async unlike(u: string, s: string) {
    if (!this.likes.delete(this.k(u, s))) return false;
    this.bump(s, -1);
    return true;
  }
  async bookmark(u: string, s: string) {
    if (!this.saves.has(this.k(u, s))) this.saves.set(this.k(u, s), { userId: u, storyId: s, createdAt: nextDate() });
  }
  async unbookmark(u: string, s: string) {
    this.saves.delete(this.k(u, s));
  }
  async state(u: string, s: string) {
    return { liked: this.likes.has(this.k(u, s)), bookmarked: this.saves.has(this.k(u, s)) };
  }
  async saved(u: string, after: After, limit: number) {
    return [...this.saves.values()]
      .filter((x) => x.userId === u && before(x.createdAt, x.storyId, after))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.storyId < b.storyId ? 1 : -1))
      .slice(0, limit)
      .map(({ storyId, createdAt }) => ({ storyId, createdAt }));
  }
}

export class InMemoryCommentsRepository implements CommentsRepository {
  readonly rows: CommentRecord[] = [];
  constructor(
    private readonly stories: InMemoryStoriesRepository,
    private readonly authors: CommentAuthor[] = [],
  ) {}
  private bump(storyId: string, by: number) {
    const r = this.stories.rows.find((x) => x.id === storyId);
    if (r) r.commentsCount = Math.max(0, r.commentsCount + by);
  }

  async create(input: NewComment) {
    const c: CommentRecord = {
      id: uuidv7(),
      ...input,
      createdAt: nextDate(),
      deletedAt: null,
      author: this.authors.find((a) => a.id === input.userId) ?? null,
    };
    this.rows.push(c);
    this.bump(input.storyId, 1);
    return { ...c };
  }
  async findById(id: string) {
    const c = this.rows.find((x) => x.id === id);
    return c ? { ...c } : null;
  }
  async listTopLevel(storyId: string, after: After, limit: number) {
    return this.rows
      .filter((c) => c.storyId === storyId && !c.parentId && before(c.createdAt, c.id, after))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }
  async replies(parentIds: string[]) {
    return this.rows
      .filter((c) => c.parentId && parentIds.includes(c.parentId))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async remove(id: string) {
    const c = this.rows.find((x) => x.id === id);
    if (!c || c.deletedAt) return false;
    c.deletedAt = nextDate();
    this.bump(c.storyId, -1);
    return true;
  }
}

export class InMemoryNotificationsRepository implements NotificationsRepository {
  readonly rows: (NewNotification & { id: string; createdAt: Date; readAt: Date | null })[] = [];
  /** follower → writers they follow, for fan-out. */
  readonly follows: { followerId: string; creatorId: string }[] = [];

  async create(n: NewNotification) {
    this.rows.push({ ...n, id: uuidv7(), createdAt: nextDate(), readAt: null });
  }
  async createOnce(n: NewNotification) {
    if (this.rows.some((r) => r.userId === n.userId && r.type === n.type && r.actorId === n.actorId && r.storyId === n.storyId)) return false;
    await this.create(n);
    return true;
  }
  async fanOutToFollowers(creatorId: string, storyId: string) {
    const targets = this.follows.filter((f) => f.creatorId === creatorId).map((f) => f.followerId);
    let n = 0;
    for (const userId of targets) {
      if (this.rows.some((r) => r.userId === userId && r.type === 'story.published' && r.storyId === storyId)) continue;
      await this.create({ userId, type: 'story.published', actorId: creatorId, storyId, commentId: null });
      n++;
    }
    return n;
  }
  async list(userId: string, after: After, limit: number): Promise<NotificationRecord[]> {
    return this.rows
      .filter((r) => r.userId === userId && before(r.createdAt, r.id, after))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit)
      .map((r) => ({
        id: r.id,
        type: r.type,
        actor: null,
        story: null,
        comment: null,
        reason: r.reason ?? null,
        amountMinor: r.amountMinor ?? null,
        message: r.message ?? null,
        readAt: r.readAt,
        createdAt: r.createdAt,
      }));
  }
  async unreadCount(userId: string) {
    return this.rows.filter((r) => r.userId === userId && !r.readAt).length;
  }
  async markRead(userId: string, ids: string[] | undefined) {
    for (const r of this.rows) if (r.userId === userId && !r.readAt && (!ids || ids.includes(r.id))) r.readAt = new Date();
  }
}

export class InMemoryReportsRepository implements ReportsRepository {
  readonly rows: (NewReport & { id: string; status: ReportStatus; createdAt: Date })[] = [];
  readonly actions: { adminId: string; targetType: ReportTarget; targetId: string; action: ModerationActionKind; reason: string }[] = [];

  async create(input: NewReport) {
    const dup = this.rows.some(
      (r) => r.status === 'open' && r.reporterId === input.reporterId && r.targetType === input.targetType && r.targetId === input.targetId,
    );
    if (!dup) this.rows.push({ ...input, id: uuidv7(), status: 'open', createdAt: nextDate() });
  }
  async groups(status: ReportStatus, offset: number, limit: number): Promise<ReportGroup[]> {
    const byTarget = new Map<string, typeof this.rows>();
    for (const r of this.rows.filter((x) => x.status === status)) {
      const k = `${r.targetType}|${r.targetId}`;
      byTarget.set(k, [...(byTarget.get(k) ?? []), r]);
    }
    return [...byTarget.values()]
      .map((rs): ReportGroup => {
        const counts = new Map<NewReport['reason'], number>();
        for (const r of rs) counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
        return {
          targetType: rs[0]!.targetType,
          targetId: rs[0]!.targetId,
          reportCount: rs.length,
          reasons: [...counts].map(([reason, count]) => ({ reason, count })),
          details: rs.flatMap((r) => (r.details ? [r.details] : [])),
          firstAt: rs[0]!.createdAt,
          lastAt: rs[rs.length - 1]!.createdAt,
        };
      })
      .sort((a, b) => b.reportCount - a.reportCount || a.firstAt.getTime() - b.firstAt.getTime())
      .slice(offset, offset + limit);
  }
  async resolve(targetType: ReportTarget, targetId: string, status: 'actioned' | 'dismissed') {
    let n = 0;
    for (const r of this.rows) {
      if (r.status === 'open' && r.targetType === targetType && r.targetId === targetId) {
        r.status = status;
        n++;
      }
    }
    return n;
  }
  async recordAction(input: (typeof this.actions)[number]) {
    this.actions.push(input);
  }
}
