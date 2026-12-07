import { Inject, Injectable } from '@nestjs/common';
import { NotFoundError, ValidationError } from '../../../platform/http/app-error';
import type { Tx } from '../../../platform/db/tx';
import type { StoryWithCreator } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import type { Collection, CollectionPatch, FeaturedItem, FeaturedKind } from '../models/discovery.model';
import { CURATION_REPOSITORY, type CurationRepository } from '../repositories/curation.repository';
import { DISCOVERY_REPOSITORY, type DiscoveryRepository } from '../repositories/discovery.repository';
import { isWriter } from './social.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "https://pods.ng/s/the-rain-1a2b3c4d" → "the-rain-1a2b3c4d"; "@ada" → "ada". */
export function refFromInput(input: string): string {
  const trimmed = input.trim();
  const path = trimmed.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0]!;
  const last = path.split('/').filter(Boolean).pop() ?? '';
  return last.replace(/^@/, '').toLowerCase();
}

export interface FeaturedRow {
  item: FeaturedItem;
  label: string;
  handle: string | null;
  active: boolean;
}

export interface CollectionWithStories {
  collection: Collection;
  stories: StoryWithCreator[];
}

/** What admins pick for Explore. Auditing and transactions are the admin module's job. */
@Injectable()
export class CurationService {
  constructor(
    @Inject(CURATION_REPOSITORY) private readonly curation: CurationRepository,
    @Inject(DISCOVERY_REPOSITORY) private readonly discovery: DiscoveryRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
  ) {}

  async listFeatured(now = new Date()): Promise<FeaturedRow[]> {
    const items = await this.curation.allFeatured();
    const stories = new Map(
      (await this.stories.findManyWithCreators(items.filter((i) => i.kind === 'story').map((i) => i.refId))).map((s) => [s.id, s]),
    );
    const creators = new Map(
      (await this.discovery.creators(items.filter((i) => i.kind === 'creator').map((i) => i.refId))).map((c) => [c.id, c]),
    );
    return items.map((item) => {
      const story = item.kind === 'story' ? stories.get(item.refId) : undefined;
      const creator = item.kind === 'creator' ? creators.get(item.refId) : undefined;
      const live = item.startsAt <= now && (!item.endsAt || item.endsAt > now);
      return {
        item,
        label: story ? story.title || 'Untitled' : creator ? creator.displayName : '(removed)',
        handle: story ? story.slug : creator ? creator.username : null,
        active: live && (item.kind === 'story' ? story?.status === 'published' : !!creator),
      };
    });
  }

  /** Resolves a story link/slug/id or a writer @username/id to the thing being featured. */
  async resolveRef(kind: FeaturedKind, input: string, tx?: Tx): Promise<{ refId: string; label: string }> {
    const ref = refFromInput(input);
    if (kind === 'story') {
      const story = ref ? await this.stories.findWithCreator(UUID.test(ref) ? { id: ref } : { slug: ref }, tx) : null;
      if (!story) throw new ValidationError({ ref: ['No story found for that link'] });
      if (story.status !== 'published') throw new ValidationError({ ref: ['Only published stories can be featured'] });
      return { refId: story.id, label: story.title };
    }
    const profile = ref ? await this.discovery.findProfile(UUID.test(ref) ? { id: ref } : { username: ref }, tx) : null;
    if (!profile) throw new ValidationError({ ref: ['No writer found with that username'] });
    if (!isWriter(profile)) throw new ValidationError({ ref: ['That account has no published stories'] });
    return { refId: profile.id, label: profile.displayName };
  }

  createFeatured(input: { kind: FeaturedKind; refId: string; startsAt: Date; endsAt: Date | null; sortOrder: number; createdBy: string }, tx: Tx) {
    return this.curation.createFeatured(input, tx);
  }

  async deleteFeatured(id: string, tx: Tx): Promise<FeaturedItem> {
    const item = await this.curation.findFeatured(id, tx);
    if (!item) throw new NotFoundError('featured item');
    await this.curation.deleteFeatured(id, tx);
    return item;
  }

  private async attach(collections: Collection[]): Promise<CollectionWithStories[]> {
    const ids = [...new Set(collections.flatMap((c) => c.storyIds))];
    const stories = new Map((await this.stories.findManyWithCreators(ids)).map((s) => [s.id, s]));
    return collections.map((collection) => ({
      collection,
      stories: collection.storyIds.flatMap((id) => (stories.has(id) ? [stories.get(id)!] : [])),
    }));
  }

  async listCollections(): Promise<CollectionWithStories[]> {
    return this.attach(await this.curation.collections(false));
  }

  async getCollection(id: string, tx?: Tx): Promise<CollectionWithStories> {
    const c = await this.curation.findCollection(id, tx);
    if (!c) throw new NotFoundError('collection');
    return (await this.attach([c]))[0]!;
  }

  async createCollection(input: { title: string; description: string }, tx: Tx) {
    const c = await this.curation.createCollection(input, tx);
    return (await this.attach([c]))[0]!;
  }

  async updateCollection(id: string, patch: CollectionPatch & { storyIds?: string[] }, tx: Tx) {
    await this.getCollection(id, tx);
    const { storyIds, ...fields } = patch;
    if (Object.keys(fields).length) await this.curation.updateCollection(id, fields, tx);
    if (storyIds) {
      const unique = [...new Set(storyIds)];
      const found = await this.stories.findManyWithCreators(unique, tx);
      if (found.length !== unique.length) throw new ValidationError({ storyIds: ['Some stories no longer exist'] });
      await this.curation.setCollectionStories(id, unique, tx);
    }
    return this.getCollection(id, tx);
  }

  async deleteCollection(id: string, tx: Tx): Promise<Collection> {
    const { collection } = await this.getCollection(id, tx);
    await this.curation.deleteCollection(id, tx);
    return collection;
  }
}
