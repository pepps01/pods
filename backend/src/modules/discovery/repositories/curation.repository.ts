import type { Tx } from '../../../platform/db/tx';
import type { Collection, CollectionPatch, FeaturedItem, FeaturedKind, NewFeaturedItem } from '../models/discovery.model';

export const CURATION_REPOSITORY = Symbol('CurationRepository');

/** Featured items and collections, managed by admins and shown on Explore. */
export interface CurationRepository {
  /** Items whose window contains `now`, in display order. */
  activeFeatured(kind: FeaturedKind, now: Date, limit: number, tx?: Tx): Promise<FeaturedItem[]>;
  allFeatured(tx?: Tx): Promise<FeaturedItem[]>;
  findFeatured(id: string, tx?: Tx): Promise<FeaturedItem | null>;
  createFeatured(input: NewFeaturedItem, tx?: Tx): Promise<FeaturedItem>;
  deleteFeatured(id: string, tx?: Tx): Promise<void>;

  collections(publishedOnly: boolean, tx?: Tx): Promise<Collection[]>;
  findCollection(id: string, tx?: Tx): Promise<Collection | null>;
  createCollection(input: { title: string; description: string }, tx?: Tx): Promise<Collection>;
  updateCollection(id: string, patch: CollectionPatch, tx?: Tx): Promise<void>;
  setCollectionStories(id: string, storyIds: string[], tx?: Tx): Promise<void>;
  deleteCollection(id: string, tx?: Tx): Promise<void>;
}
