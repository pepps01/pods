import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import { MqService } from '../../../platform/mq/mq.service';
import type { StoryWithCreator } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import type { IdPage, ProfileRecord } from '../models/discovery.model';
import { DISCOVERY_REPOSITORY, type DiscoveryRepository } from '../repositories/discovery.repository';
import { FOLLOWS_REPOSITORY, type FollowsRepository } from '../repositories/follows.repository';

export interface Paged<T> {
  items: T[];
  nextCursor: string | null;
}

export interface ProfileView {
  profile: ProfileRecord;
  isCreator: boolean;
  isFollowing: boolean | null;
  isSelf: boolean;
}

export const isWriter = (p: Pick<ProfileRecord, 'role' | 'storyCount'>) => p.role === 'creator' || p.storyCount > 0;

/** Hydrates an ordered id page into published stories, with the next keyset cursor. */
export async function hydratePage(stories: StoriesRepository, page: IdPage, limit: number): Promise<Paged<StoryWithCreator>> {
  const visible = page.rows.slice(0, limit);
  const items = (await stories.findManyWithCreators(visible.map((r) => r.id))).filter((s) => s.status === 'published');
  const last = visible[visible.length - 1];
  return { items, nextCursor: page.rows.length > limit && last ? encodeKeyset(last.publishedAt, last.id) : null };
}

/** Public profiles and following (PRD §5 "Follow and unfollow creators"). */
@Injectable()
export class SocialService {
  private readonly log = new Logger(SocialService.name);

  constructor(
    @Inject(DISCOVERY_REPOSITORY) private readonly discovery: DiscoveryRepository,
    @Inject(FOLLOWS_REPOSITORY) private readonly follows: FollowsRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly mq: MqService,
  ) {}

  async profile(actor: Actor | null, username: string): Promise<ProfileView> {
    const profile = await this.discovery.findProfile({ username });
    if (!profile) throw new NotFoundError('user');
    const isSelf = actor?.id === profile.id;
    return {
      profile,
      isCreator: isWriter(profile),
      isSelf,
      isFollowing: actor && !isSelf ? await this.follows.isFollowing(actor.id, profile.id) : actor ? false : null,
    };
  }

  async storiesBy(username: string, cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    const profile = await this.discovery.findProfile({ username });
    if (!profile) throw new NotFoundError('user');
    const after = decodeKeyset(cursor);
    const page = await this.discovery.creatorStories(profile.id, { after, limit: limit + 1 });
    return hydratePage(this.stories, page, limit);
  }

  private async target(actor: Actor, creatorId: string): Promise<ProfileRecord> {
    if (creatorId === actor.id) throw new ValidationError({ creatorId: ['You cannot follow yourself'] });
    const target = await this.discovery.findProfile({ id: creatorId });
    if (!target) throw new NotFoundError('user');
    return target;
  }

  async follow(actor: Actor, creatorId: string): Promise<{ following: boolean; followerCount: number }> {
    const target = await this.target(actor, creatorId);
    if (!isWriter(target)) throw new ValidationError({ creatorId: ['Only writers can be followed'] });
    if (await this.follows.follow(actor.id, creatorId)) {
      // Notifications (M5) fan this out.
      if (!this.mq.publish('user.followed', { followerId: actor.id, creatorId })) {
        this.log.warn(`user.followed ${actor.id}→${creatorId} not sent: broker unavailable`);
      }
    }
    return { following: true, followerCount: await this.follows.followerCount(creatorId) };
  }

  async unfollow(actor: Actor, creatorId: string): Promise<{ following: boolean; followerCount: number }> {
    await this.target(actor, creatorId);
    await this.follows.unfollow(actor.id, creatorId);
    return { following: false, followerCount: await this.follows.followerCount(creatorId) };
  }
}
