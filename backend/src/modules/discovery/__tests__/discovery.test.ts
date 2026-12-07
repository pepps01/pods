import { describe, expect, it } from 'vitest';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import type { MqService } from '../../../platform/mq/mq.service';
import { actor } from '../../__tests__/fakes';
import type { StoriesRepository } from '../../stories/repositories/stories.repository';
import type { ProfileRecord } from '../models/discovery.model';
import type { DiscoveryRepository } from '../repositories/discovery.repository';
import { InMemoryFollowsRepository } from '../repositories/follows.repository.memory';
import { refFromInput } from '../services/curation.service';
import { pickRings, toTsQuery } from '../services/feeds.service';
import { SocialService } from '../services/social.service';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const READER = '0193a1b2-0000-7000-8000-00000000000b';
const LURKER = '0193a1b2-0000-7000-8000-00000000000c';

const profile = (id: string, role: ProfileRecord['role'], storyCount: number): ProfileRecord => ({
  id,
  username: id.slice(-1),
  displayName: id,
  bio: null,
  followerCount: 0,
  followingCount: 0,
  storyCount,
  role,
  createdAt: new Date(),
  avatarMediaId: null,
});

describe('SocialService', () => {
  const people = [profile(WRITER, 'creator', 2), profile(READER, 'reader', 0), profile(LURKER, 'reader', 0)];
  const discovery = {
    findProfile: async (by: { id: string } | { username: string }) =>
      people.find((p) => ('id' in by ? p.id === by.id : p.username === by.username)) ?? null,
  } as unknown as DiscoveryRepository;
  const sent: string[] = [];
  const mq = { publish: (k: string) => (sent.push(k), true) } as unknown as MqService;
  const make = () => {
    const follows = new InMemoryFollowsRepository();
    return { follows, social: new SocialService(discovery, follows, {} as StoriesRepository, mq) };
  };

  it('follows a writer once and announces it once', async () => {
    const { social } = make();
    sent.length = 0;
    expect(await social.follow(actor(READER, 'reader'), WRITER)).toEqual({ following: true, followerCount: 1 });
    expect(await social.follow(actor(READER, 'reader'), WRITER)).toEqual({ following: true, followerCount: 1 });
    expect(sent).toEqual(['user.followed']);
    expect(await social.unfollow(actor(READER, 'reader'), WRITER)).toEqual({ following: false, followerCount: 0 });
  });

  it('refuses self-follows, non-writers and unknown users', async () => {
    const { social } = make();
    await expect(social.follow(actor(WRITER, 'creator'), WRITER)).rejects.toBeInstanceOf(ValidationError);
    await expect(social.follow(actor(READER, 'reader'), LURKER)).rejects.toBeInstanceOf(ValidationError);
    await expect(social.follow(actor(READER, 'reader'), '0193a1b2-0000-7000-8000-0000000000ff')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('shows follow state only to signed-in visitors', async () => {
    const { social } = make();
    expect((await social.profile(null, 'a')).isFollowing).toBeNull();
    expect((await social.profile(actor(READER, 'reader'), 'a')).isFollowing).toBe(false);
    expect((await social.profile(actor(WRITER, 'creator'), 'a')).isSelf).toBe(true);
  });
});

describe('pickRings', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 1, h));
  it('puts unread rings first and opens the oldest unread story', () => {
    const rings = pickRings([
      { creatorId: 'a', storyId: 'a1', publishedAt: at(1), seen: true },
      { creatorId: 'a', storyId: 'a2', publishedAt: at(5), seen: true },
      { creatorId: 'b', storyId: 'b1', publishedAt: at(2), seen: false },
      { creatorId: 'b', storyId: 'b2', publishedAt: at(3), seen: false },
      { creatorId: 'b', storyId: 'b3', publishedAt: at(4), seen: true },
    ]);
    expect(rings.map((r) => [r.creatorId, r.storyId, r.unseen, r.newCount])).toEqual([
      ['b', 'b1', true, 2],
      ['a', 'a2', false, 0],
    ]);
  });
});

describe('toTsQuery', () => {
  it('keeps only letters and numbers, as prefix terms', () => {
    expect(toTsQuery("Lagos rain!")).toBe('lagos:* & rain:*');
    expect(toTsQuery("'); drop table stories; --")).toBe('drop:* & table:* & stories:*');
    expect(toTsQuery('!!!')).toBeNull();
    expect(toTsQuery('Ọ̀tọ̀ nnà')).toContain(':*');
  });
});

describe('refFromInput', () => {
  it('accepts links, slugs and usernames', () => {
    expect(refFromInput('https://pods.ng/s/the-rain-1a2b3c4d?x=1')).toBe('the-rain-1a2b3c4d');
    expect(refFromInput('@Ada')).toBe('ada');
    expect(refFromInput('http://localhost:3000/u/ada')).toBe('ada');
  });
});
