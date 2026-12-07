import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { NotFoundError } from '../../../platform/http/app-error';
import { decodeKeyset, decodeOffset, encodeOffset } from '../../../platform/http/cursor';
import type { Category } from '../../categories/models/category.model';
import { CategoriesService } from '../../categories/services/categories.service';
import type { StoryWithCreator } from '../../stories/models/story.model';
import { STORIES_REPOSITORY, type StoriesRepository } from '../../stories/repositories/stories.repository';
import type { CreatorSummary, RecentFollowedStory, TagCount } from '../models/discovery.model';
import { CURATION_REPOSITORY, type CurationRepository } from '../repositories/curation.repository';
import { DISCOVERY_REPOSITORY, type DiscoveryRepository } from '../repositories/discovery.repository';
import { hydratePage, type Paged } from './social.service';

export const RING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const RING_LIMIT = 30;

export interface RingPick {
  creatorId: string;
  storyId: string;
  unseen: boolean;
  newCount: number;
  latest: Date;
}

/**
 * Groups a reader's recent stories from followed writers into rings: unread rings first,
 * each opening its oldest unread story (so a reader catches up in order), else the newest.
 */
export function pickRings(rows: RecentFollowedStory[], limit = RING_LIMIT): RingPick[] {
  const by = new Map<string, RecentFollowedStory[]>();
  for (const r of rows) by.set(r.creatorId, [...(by.get(r.creatorId) ?? []), r]);
  const rings = [...by.entries()].map(([creatorId, list]): RingPick => {
    const sorted = [...list].sort((a, b) => a.publishedAt.getTime() - b.publishedAt.getTime());
    const unseen = sorted.filter((s) => !s.seen);
    const open = unseen[0] ?? sorted[sorted.length - 1]!;
    return { creatorId, storyId: open.storyId, unseen: unseen.length > 0, newCount: unseen.length, latest: sorted[sorted.length - 1]!.publishedAt };
  });
  return rings
    .sort((a, b) => Number(b.unseen) - Number(a.unseen) || b.latest.getTime() - a.latest.getTime())
    .slice(0, limit);
}

/** Search text → a safe prefix tsquery ("lagos rain" → "lagos:* & rain:*"), or null. */
export function toTsQuery(text: string): string | null {
  const terms = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8);
  return terms.length ? terms.map((t) => `${t}:*`).join(' & ') : null;
}

export interface Ring {
  story: StoryWithCreator;
  unseen: boolean;
  newCount: number;
}

export interface SearchResult {
  stories: StoryWithCreator[];
  creators: CreatorSummary[];
  tags: TagCount[];
  nextCursor: string | null;
}

export interface Explore {
  categories: Category[];
  featuredStories: StoryWithCreator[];
  featuredCreators: CreatorSummary[];
  collections: { id: string; title: string; description: string; stories: StoryWithCreator[] }[];
  trending: StoryWithCreator[];
}

/** Home feeds, rings, category pages, search and Explore (PRD §5 "Discovery"). */
@Injectable()
export class FeedsService {
  constructor(
    @Inject(DISCOVERY_REPOSITORY) private readonly discovery: DiscoveryRepository,
    @Inject(CURATION_REPOSITORY) private readonly curation: CurationRepository,
    @Inject(STORIES_REPOSITORY) private readonly stories: StoriesRepository,
    private readonly categories: CategoriesService,
  ) {}

  private async published(ids: string[]): Promise<StoryWithCreator[]> {
    return (await this.stories.findManyWithCreators(ids)).filter((s) => s.status === 'published');
  }

  /** Ranked lists page by offset: fetch one extra to know whether there is more. */
  private async ranked(fetch: (offset: number, limit: number) => Promise<string[]>, cursor: string | undefined, limit: number) {
    const offset = decodeOffset(cursor);
    const ids = await fetch(offset, limit + 1);
    return {
      items: await this.published(ids.slice(0, limit)),
      nextCursor: ids.length > limit ? encodeOffset(offset + limit) : null,
    };
  }

  async following(actor: Actor, cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    const page = await this.discovery.followingStories(actor.id, { after: decodeKeyset(cursor), limit: limit + 1 });
    return hydratePage(this.stories, page, limit);
  }

  trending(cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    return this.ranked((o, l) => this.discovery.trendingStories(o, l), cursor, limit);
  }

  /** Visitors get trending; readers get unread stories ranked for them. */
  forYou(actor: Actor | null, cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    if (!actor) return this.trending(cursor, limit);
    return this.ranked((o, l) => this.discovery.forYouStories(actor.id, o, l), cursor, limit);
  }

  async category(slug: string, cursor: string | undefined, limit: number): Promise<Paged<StoryWithCreator>> {
    const page = await this.discovery.categoryStories(slug, { after: decodeKeyset(cursor), limit: limit + 1 });
    if (!page) throw new NotFoundError('category');
    return hydratePage(this.stories, page, limit);
  }

  async rings(actor: Actor, now = new Date()): Promise<Ring[]> {
    const picks = pickRings(await this.discovery.recentFromFollowed(actor.id, new Date(now.getTime() - RING_WINDOW_MS)));
    const stories = new Map((await this.published(picks.map((p) => p.storyId))).map((s) => [s.id, s]));
    return picks.flatMap((p) => {
      const story = stories.get(p.storyId);
      return story ? [{ story, unseen: p.unseen, newCount: p.newCount }] : [];
    });
  }

  async search(q: string, type: 'stories' | 'creators' | 'tags', cursor: string | undefined, limit: number): Promise<SearchResult> {
    const empty: SearchResult = { stories: [], creators: [], tags: [], nextCursor: null };
    const text = q.replace(/^[@#]/, '').trim();
    if (!text) return empty;
    if (type === 'tags') return { ...empty, tags: await this.discovery.searchTags(text, 20) };
    if (type === 'creators') {
      const offset = decodeOffset(cursor);
      const rows = await this.discovery.searchCreators(text, offset, limit + 1);
      return { ...empty, creators: rows.slice(0, limit), nextCursor: rows.length > limit ? encodeOffset(offset + limit) : null };
    }
    const tsquery = toTsQuery(text);
    if (!tsquery) return empty;
    const page = await this.ranked((o, l) => this.discovery.searchStories(tsquery, o, l), cursor, limit);
    return { ...empty, stories: page.items, nextCursor: page.nextCursor };
  }

  async explore(now = new Date()): Promise<Explore> {
    const [categories, featuredStoryItems, featuredCreatorItems, collections, trendingIds] = await Promise.all([
      this.categories.list(),
      this.curation.activeFeatured('story', now, 12),
      this.curation.activeFeatured('creator', now, 12),
      this.curation.collections(true),
      this.discovery.trendingStories(0, 10),
    ]);
    const collectionIds = collections.flatMap((c) => c.storyIds.slice(0, 12));
    const all = new Map(
      (await this.published([...new Set([...featuredStoryItems.map((f) => f.refId), ...collectionIds, ...trendingIds])])).map((s) => [s.id, s]),
    );
    const pick = (ids: string[]) => ids.flatMap((id) => (all.has(id) ? [all.get(id)!] : []));
    return {
      categories,
      featuredStories: pick(featuredStoryItems.map((f) => f.refId)),
      featuredCreators: await this.discovery.creators(featuredCreatorItems.map((f) => f.refId)),
      collections: collections
        .map((c) => ({ id: c.id, title: c.title, description: c.description, stories: pick(c.storyIds.slice(0, 12)) }))
        .filter((c) => c.stories.length > 0),
      trending: pick(trendingIds),
    };
  }
}
