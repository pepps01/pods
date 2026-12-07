/** Domain models for following, feeds, search and curation. */

export interface CreatorSummary {
  id: string;
  username: string;
  displayName: string;
  bio: string | null;
  followerCount: number;
  storyCount: number;
}

export interface ProfileRecord extends CreatorSummary {
  role: 'reader' | 'creator' | 'admin';
  avatarMediaId: string | null;
  followingCount: number;
  createdAt: Date;
}

/** A recent story from a followed writer, and whether the reader has opened it. */
export interface RecentFollowedStory {
  storyId: string;
  creatorId: string;
  publishedAt: Date;
  seen: boolean;
}

export interface KeysetPage {
  after?: { at: Date; id: string };
  limit: number;
}

export interface IdPage {
  /** Rows of (id, published_at) so the caller can build the next cursor. */
  rows: { id: string; publishedAt: Date }[];
}

export interface TagCount {
  name: string;
  storyCount: number;
}

export type FeaturedKind = 'story' | 'creator';

export interface FeaturedItem {
  id: string;
  kind: FeaturedKind;
  refId: string;
  startsAt: Date;
  endsAt: Date | null;
  sortOrder: number;
  createdAt: Date;
}

export interface NewFeaturedItem {
  kind: FeaturedKind;
  refId: string;
  startsAt: Date;
  endsAt: Date | null;
  sortOrder: number;
  createdBy: string;
}

export interface Collection {
  id: string;
  title: string;
  description: string;
  published: boolean;
  sortOrder: number;
  storyIds: string[];
  updatedAt: Date;
}

export interface CollectionPatch {
  title?: string;
  description?: string;
  published?: boolean;
  sortOrder?: number;
}
