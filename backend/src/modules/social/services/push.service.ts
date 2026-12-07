import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { PUSH, type PushPort } from '../../../platform/push/push.port';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import { UsersService } from '../../users/services/users.service';
import { type PushPlatform, pushText } from '../models/push.model';
import type { NewNotification } from '../models/social.model';
import { PUSH_TOKENS_REPOSITORY, type PushTokensRepository } from '../repositories/push-tokens.repository';

/** Phone pushes for notifications. Failures never break the in-app notification. */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);

  constructor(
    @Inject(PUSH_TOKENS_REPOSITORY) private readonly tokens: PushTokensRepository,
    @Inject(PUSH) private readonly push: PushPort,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly users: UsersService,
  ) {}

  register(actor: Actor, token: string, platform: PushPlatform, now = new Date()) {
    return this.tokens.upsert(actor.id, token, platform, now);
  }

  unregister(actor: Actor, token: string) {
    return this.tokens.remove(actor.id, token);
  }

  async notify(n: NewNotification): Promise<void> {
    try {
      const to = await this.tokens.forUser(n.userId);
      if (!to.length) return;
      const who = n.actorId ? await this.users.getById(n.actorId).then((u) => u.profile.displayName, () => null) : null;
      const story = n.storyId ? await this.stories.findById(n.storyId) : null;
      const text = pushText(n, who, story);
      if (!text) return;
      const { invalidTokens } = await this.push.send(to.map((t) => ({ to: t, title: text.title, body: text.body, data: { url: text.url } })));
      await this.tokens.removeTokens(invalidTokens);
    } catch (e) {
      this.log.warn(`push for ${n.type} failed: ${(e as Error).message}`);
    }
  }
}
