import {
  AdminCollection,
  AdminCollectionList,
  AdminFeaturedItem,
  AdminFeaturedList,
  CreatorCard,
  ExploreResponse,
  PublicProfile,
  RingList,
  SearchResponse,
  StoryCardList,
  type SearchType,
} from '@pods/contracts';
import type { StoryWithCreator } from '../../stories/models/story.model';
import { cardFields } from '../../reading/views/reader.view';
import type { CreatorSummary } from '../models/discovery.model';
import type { CollectionWithStories, FeaturedRow } from '../services/curation.service';
import type { Explore, Ring, SearchResult } from '../services/feeds.service';
import type { Paged, ProfileView } from '../services/social.service';

const creatorFields = (c: CreatorSummary): CreatorCard => ({
  id: c.id,
  username: c.username,
  displayName: c.displayName,
  bio: c.bio,
  followerCount: c.followerCount,
  storyCount: c.storyCount,
});

export const toStoryListView = (page: Paged<StoryWithCreator>): StoryCardList =>
  StoryCardList.parse({ items: page.items.map(cardFields), nextCursor: page.nextCursor });

export const toProfileView = (v: ProfileView): PublicProfile =>
  PublicProfile.parse({
    ...creatorFields(v.profile),
    followingCount: v.profile.followingCount,
    isCreator: v.isCreator,
    isFollowing: v.isFollowing,
    isSelf: v.isSelf,
    avatarMediaId: v.profile.avatarMediaId,
    joinedAt: v.profile.createdAt.toISOString(),
  });

export const toRingListView = (rings: Ring[]): RingList =>
  RingList.parse({
    items: rings.map((r) => ({
      creator: r.story.creator,
      story: { id: r.story.id, slug: r.story.slug, title: r.story.title, coverColor: r.story.coverColor },
      unseen: r.unseen,
      newCount: r.newCount,
    })),
  });

export const toSearchView = (type: SearchType, r: SearchResult): SearchResponse =>
  SearchResponse.parse({
    type,
    stories: r.stories.map(cardFields),
    creators: r.creators.map(creatorFields),
    tags: r.tags,
    nextCursor: r.nextCursor,
  });

export const toExploreView = (e: Explore): ExploreResponse =>
  ExploreResponse.parse({
    categories: e.categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug })),
    featuredStories: e.featuredStories.map(cardFields),
    featuredCreators: e.featuredCreators.map(creatorFields),
    collections: e.collections.map((c) => ({ ...c, stories: c.stories.map(cardFields) })),
    trending: e.trending.map(cardFields),
  });

export const toAdminFeaturedView = (r: FeaturedRow): AdminFeaturedItem =>
  AdminFeaturedItem.parse({
    id: r.item.id,
    kind: r.item.kind,
    refId: r.item.refId,
    label: r.label,
    handle: r.handle,
    startsAt: r.item.startsAt.toISOString(),
    endsAt: r.item.endsAt ? r.item.endsAt.toISOString() : null,
    sortOrder: r.item.sortOrder,
    active: r.active,
  });

export const toAdminFeaturedListView = (rows: FeaturedRow[]): AdminFeaturedList =>
  AdminFeaturedList.parse({ items: rows.map(toAdminFeaturedView) });

export const toAdminCollectionView = ({ collection: c, stories }: CollectionWithStories): AdminCollection =>
  AdminCollection.parse({
    id: c.id,
    title: c.title,
    description: c.description,
    published: c.published,
    sortOrder: c.sortOrder,
    stories: stories.map((s) => ({ ...cardFields(s), status: s.status })),
    updatedAt: c.updatedAt.toISOString(),
  });

export const toAdminCollectionListView = (list: CollectionWithStories[]): AdminCollectionList =>
  AdminCollectionList.parse({ items: list.map(toAdminCollectionView) });
