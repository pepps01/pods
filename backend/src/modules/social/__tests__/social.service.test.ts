import { beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../platform/http/app-error';
import type { MqService } from '../../../platform/mq/mq.service';
import { actor, fakeMedia, fakeUow, noLimits } from '../../__tests__/fakes';
import { InMemoryCategoriesRepository } from '../../categories/repositories/categories.repository.memory';
import { CategoriesService } from '../../categories/services/categories.service';
import { InMemorySegmentsRepository } from '../../stories/repositories/segments.repository.memory';
import { InMemoryStoriesRepository } from '../../stories/repositories/stories.repository.memory';
import { StoriesService } from '../../stories/services/stories.service';
import { NotFoundError as UserNotFound } from '../../../platform/http/app-error';
import type { UsersService } from '../../users/services/users.service';
import {
  InMemoryCommentsRepository,
  InMemoryEngagementRepository,
  InMemoryNotificationsRepository,
  InMemoryReportsRepository,
} from '../repositories/social.repositories.memory';
import { CommentsService } from '../services/comments.service';
import { EngagementService } from '../services/engagement.service';
import { ModerationService } from '../services/moderation.service';
import type { PushService } from '../services/push.service';
import { NotificationsService } from '../services/notifications.service';
import { ReportsService } from '../services/reports.service';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const READER = '0193a1b2-0000-7000-8000-00000000000b';
const OTHER = '0193a1b2-0000-7000-8000-00000000000d';
const ADMIN = '0193a1b2-0000-7000-8000-00000000000c';

const people = [
  { id: WRITER, username: 'ada', displayName: 'Ada' },
  { id: READER, username: 'bayo', displayName: 'Bayo' },
  { id: OTHER, username: 'chi', displayName: 'Chi' },
];

describe('social', () => {
  let events: { key: string; payload: Record<string, unknown> }[];
  let stories: InMemoryStoriesRepository;
  let writing: StoriesService;
  let engagementRepo: InMemoryEngagementRepository;
  let commentsRepo: InMemoryCommentsRepository;
  let notificationsRepo: InMemoryNotificationsRepository;
  let reportsRepo: InMemoryReportsRepository;
  let engagement: EngagementService;
  let comments: CommentsService;
  let notifications: NotificationsService;
  let reports: ReportsService;
  let moderation: ModerationService;
  const writer = actor(WRITER, 'creator');
  const me = actor(READER, 'reader');
  const other = actor(OTHER, 'reader');
  const admin = actor(ADMIN, 'admin');

  beforeEach(() => {
    events = [];
    const mq = {
      publish: (key: string, payload: Record<string, unknown>) => {
        events.push({ key, payload });
        return true;
      },
    } as unknown as MqService;
    const segments = new InMemorySegmentsRepository();
    stories = new InMemoryStoriesRepository(segments, [], people);
    writing = new StoriesService(stories, segments, fakeUow, new CategoriesService(new InMemoryCategoriesRepository([])), mq, fakeMedia());
    engagementRepo = new InMemoryEngagementRepository(stories);
    commentsRepo = new InMemoryCommentsRepository(stories, people);
    notificationsRepo = new InMemoryNotificationsRepository();
    reportsRepo = new InMemoryReportsRepository();
    const users = {
      getById: async (id: string) => {
        const p = people.find((x) => x.id === id);
        if (!p) throw new UserNotFound('user');
        return { id, profile: p };
      },
    } as unknown as UsersService;
    engagement = new EngagementService(engagementRepo, stories, mq);
    comments = new CommentsService(commentsRepo, stories, mq, noLimits);
    notifications = new NotificationsService(notificationsRepo, commentsRepo, stories, { notify: async () => undefined } as unknown as PushService);
    reports = new ReportsService(reportsRepo, stories, commentsRepo, users, noLimits);
    moderation = new ModerationService(reportsRepo, stories, commentsRepo);
  });

  const published = async (title = 'The Long Rain') => {
    const { story } = await writing.create(writer, { title, segments: [{ body: 'One.' }, { body: 'Two.' }] });
    const s = await writing.publish(writer, story.id);
    events.length = 0;
    return s;
  };
  /** Runs what the worker would for every event published so far. */
  const drain = async () => {
    for (const e of events.splice(0)) await notifications.handle(e.key, e.payload);
  };

  describe('likes and bookmarks', () => {
    it('counts likes once per reader and tells the writer', async () => {
      const s = await published();
      expect((await engagement.like(me, s.id)).likesCount).toBe(1);
      expect((await engagement.like(me, s.id)).likesCount).toBe(1);
      expect(events.filter((e) => e.key === 'story.liked')).toHaveLength(1);
      expect(await engagement.get(me, s.id)).toMatchObject({ likesCount: 1, liked: true, bookmarked: false });
      expect(await engagement.get(null, s.id)).toMatchObject({ likesCount: 1, liked: null });
      expect((await engagement.unlike(me, s.id)).likesCount).toBe(0);
    });

    it('does not notify writers about their own likes', async () => {
      const s = await published();
      await engagement.like(writer, s.id);
      expect(events).toEqual([]);
    });

    it('hides drafts', async () => {
      const { story } = await writing.create(writer, { title: 'Draft', segments: [{ body: 'x' }] });
      await expect(engagement.like(me, story.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(engagement.bookmark(me, story.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('bookmarks idempotently', async () => {
      const s = await published();
      await engagement.bookmark(me, s.id);
      await engagement.bookmark(me, s.id);
      expect(engagementRepo.saves.size).toBe(1);
      await engagement.unbookmark(me, s.id);
      expect((await engagement.get(me, s.id)).bookmarked).toBe(false);
    });
  });

  describe('comments', () => {
    it('threads replies one level deep, even when replying to a reply', async () => {
      const s = await published();
      const top = await comments.create(me, s.id, 'Loved the ending');
      const r1 = await comments.reply(writer, top.comment.id, 'Thank you!');
      const r2 = await comments.reply(other, r1.comment.id, 'Same here');
      expect(r2.comment.parentId).toBe(top.comment.id);

      const list = await comments.list(null, s.id, undefined);
      expect(list.items).toHaveLength(1);
      expect(list.items[0]!.replies.map((r) => r.comment.body)).toEqual(['Thank you!', 'Same here']);
      expect(list.items[0]!.replies[0]!.isWriter).toBe(true);
      expect((await stories.findById(s.id))!.commentsCount).toBe(3);
    });

    it('lets the author, the writer and admins remove a comment, nobody else', async () => {
      const s = await published();
      const c = await comments.create(me, s.id, 'hello');
      await expect(comments.remove(other, c.comment.id)).rejects.toBeInstanceOf(ForbiddenError);
      expect((await comments.list(writer, s.id, undefined)).items[0]!.canDelete).toBe(true);
      expect((await comments.list(other, s.id, undefined)).items[0]!.canDelete).toBe(false);
      await comments.remove(writer, c.comment.id);
      expect((await comments.list(null, s.id, undefined)).items).toEqual([]);
      expect((await stories.findById(s.id))!.commentsCount).toBe(0);
    });

    it('keeps a removed comment as a placeholder while its replies remain', async () => {
      const s = await published();
      const c = await comments.create(me, s.id, 'first');
      await comments.reply(other, c.comment.id, 'reply');
      await comments.remove(me, c.comment.id);
      const [item] = (await comments.list(null, s.id, undefined)).items;
      expect(item!.comment.deletedAt).not.toBeNull();
      expect(item!.replies).toHaveLength(1);
    });

    it('only opens comments on published stories', async () => {
      const { story } = await writing.create(writer, { title: 'Draft', segments: [{ body: 'x' }] });
      await expect(comments.create(writer, story.id, 'note to self')).rejects.toBeInstanceOf(ValidationError);
    });

    it('pages top-level comments newest first', async () => {
      const s = await published();
      for (let i = 0; i < 25; i++) await comments.create(me, s.id, `c${i}`);
      const first = await comments.list(null, s.id, undefined);
      expect(first.items).toHaveLength(20);
      expect(first.items[0]!.comment.body).toBe('c24');
      const second = await comments.list(null, s.id, first.nextCursor!);
      expect(second.items.map((v) => v.comment.body)).toEqual(['c4', 'c3', 'c2', 'c1', 'c0']);
      expect(second.nextCursor).toBeNull();
    });
  });

  describe('notifications', () => {
    it('fans a new story out to followers', async () => {
      notificationsRepo.follows.push({ followerId: READER, creatorId: WRITER }, { followerId: OTHER, creatorId: WRITER });
      const { story } = await writing.create(writer, { title: 'New', segments: [{ body: 'x' }] });
      await writing.publish(writer, story.id);
      await drain();
      expect(notificationsRepo.rows.map((r) => [r.userId, r.type])).toEqual([
        [READER, 'story.published'],
        [OTHER, 'story.published'],
      ]);
    });

    it('notifies the writer of comments and the parent author of replies, never yourself', async () => {
      const s = await published();
      const top = await comments.create(me, s.id, 'hi');
      await comments.reply(writer, top.comment.id, 'thanks');
      await comments.reply(other, top.comment.id, 'me too');
      await comments.create(writer, s.id, 'author note');
      await drain();
      expect(notificationsRepo.rows.map((r) => [r.userId, r.type])).toEqual([
        [WRITER, 'story.commented'],
        [READER, 'comment.replied'],
        [READER, 'comment.replied'],
        [WRITER, 'story.commented'],
      ]);
    });

    it('collapses repeated likes and counts unread', async () => {
      const s = await published();
      await engagement.like(me, s.id);
      await engagement.unlike(me, s.id);
      await engagement.like(me, s.id);
      await drain();
      expect(await notifications.unreadCount(writer)).toBe(1);
      const page = await notifications.list(writer, undefined);
      expect(page.unreadCount).toBe(1);
      await notifications.markRead(writer);
      expect(await notifications.unreadCount(writer)).toBe(0);
    });

    it('ignores malformed events', async () => {
      await notifications.handle('story.liked', { actorId: 42 });
      await notifications.handle('nonsense', null);
      expect(notificationsRepo.rows).toEqual([]);
    });
  });

  describe('reports and moderation', () => {
    it('keeps one open report per reader and target, and refuses self-reports', async () => {
      const s = await published();
      await reports.create(me, { targetType: 'story', targetId: s.id, reason: 'spam' });
      await reports.create(me, { targetType: 'story', targetId: s.id, reason: 'hate' });
      await reports.create(other, { targetType: 'story', targetId: s.id, reason: 'spam', details: 'ads' });
      expect(reportsRepo.rows).toHaveLength(2);
      await expect(reports.create(writer, { targetType: 'story', targetId: s.id, reason: 'spam' })).rejects.toBeInstanceOf(ValidationError);
      await expect(reports.create(me, { targetType: 'user', targetId: READER, reason: 'spam' })).rejects.toBeInstanceOf(ValidationError);
      const [g] = await moderation.groups('open', 0, 10);
      expect(g).toMatchObject({ targetId: s.id, reportCount: 2, details: ['ads'] });
    });

    it('hides a story, resolves its reports and tells the writer; restore puts it back', async () => {
      const s = await published();
      await reports.create(me, { targetType: 'story', targetId: s.id, reason: 'spam' });
      const hidden = await moderation.act(admin, { targetType: 'story', targetId: s.id, action: 'hide', reason: 'Spam links' }, {} as never);
      expect(hidden.resolvedReports).toBe(1);
      expect((await stories.findById(s.id))!.status).toBe('hidden');
      await expect(engagement.get(me, s.id)).rejects.toBeInstanceOf(NotFoundError);

      await notifications.handle(hidden.event!.key, hidden.event!.payload);
      expect(notificationsRepo.rows[0]).toMatchObject({ userId: WRITER, type: 'story.hidden', reason: 'Spam links' });

      await moderation.act(admin, { targetType: 'story', targetId: s.id, action: 'restore', reason: 'Appeal accepted' }, {} as never);
      expect((await stories.findById(s.id))!.status).toBe('published');
      expect(reportsRepo.actions.map((a) => a.action)).toEqual(['hide', 'restore']);
    });

    it('removes a reported comment and dismisses the rest', async () => {
      const s = await published();
      const c = await comments.create(me, s.id, 'rude');
      await reports.create(other, { targetType: 'comment', targetId: c.comment.id, reason: 'harassment' });
      const out = await moderation.act(admin, { targetType: 'comment', targetId: c.comment.id, action: 'remove_comment', reason: 'Harassment' }, {} as never);
      expect(out.event).toMatchObject({ key: 'moderation.comment', payload: { authorId: READER } });
      expect((await commentsRepo.findById(c.comment.id))!.deletedAt).not.toBeNull();

      await reports.create(me, { targetType: 'user', targetId: OTHER, reason: 'other' });
      expect(
        (await moderation.act(admin, { targetType: 'user', targetId: OTHER, action: 'dismiss', reason: 'Not a problem' }, {} as never))
          .resolvedReports,
      ).toBe(1);
      await expect(
        moderation.act(admin, { targetType: 'user', targetId: OTHER, action: 'dismiss', reason: 'again' }, {} as never),
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        moderation.act(admin, { targetType: 'comment', targetId: c.comment.id, action: 'hide', reason: 'wrong' }, {} as never),
      ).rejects.toBeInstanceOf(ValidationError);
    });
  });
});
