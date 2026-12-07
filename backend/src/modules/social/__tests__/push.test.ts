import { describe, expect, it } from 'vitest';
import type { PushMessage, PushPort } from '../../../platform/push/push.port';
import type { StoriesRepository } from '../../stories/repositories/stories.repository';
import type { UsersService } from '../../users/services/users.service';
import { pushText } from '../models/push.model';
import type { PushTokensRepository } from '../repositories/push-tokens.repository';
import { PushService } from '../services/push.service';

const base = { userId: 'u1', actorId: 'a1', storyId: 's1', commentId: null };

describe('push', () => {
  it('words each notification', () => {
    expect(pushText({ ...base, type: 'tip.received', amountMinor: '50000' }, 'Bola', null)).toEqual({
      title: 'You got a tip',
      body: 'Bola tipped you ₦500',
      url: '/earnings',
    });
    expect(pushText({ ...base, type: 'story.liked' }, 'Bola', { title: 'Rain', slug: 'rain-1' })!.url).toBe('/s/rain-1');
    expect(pushText({ ...base, type: 'comment.removed' }, null, null)).toBeNull();
  });

  it('sends to every device and forgets dead tokens', async () => {
    let tokens = ['ExponentPushToken[aaaaaaaaaaaa]', 'ExponentPushToken[bbbbbbbbbbbb]'];
    const sent: PushMessage[] = [];
    const repo = {
      forUser: async () => tokens,
      removeTokens: async (dead: string[]) => void (tokens = tokens.filter((t) => !dead.includes(t))),
    } as unknown as PushTokensRepository;
    const port: PushPort = { send: async (m) => (sent.push(...m), { invalidTokens: [m[1]!.to] }) };
    const users = { getById: async () => ({ profile: { displayName: 'Bola' } }) } as unknown as UsersService;
    const stories = { findById: async () => ({ title: 'Rain', slug: 'rain-1' }) } as unknown as StoriesRepository;
    await new PushService(repo, port, stories, users).notify({ ...base, type: 'story.commented' });
    expect(sent.map((m) => m.body)).toEqual(['Bola commented on Rain', 'Bola commented on Rain']);
    expect(tokens).toEqual(['ExponentPushToken[aaaaaaaaaaaa]']);
  });
});
