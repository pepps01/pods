import type { Tx } from '../../../platform/db/tx';
import type {
  NewStory,
  Page,
  PublishedFilter,
  Story,
  StoryListFilter,
  StoryPatch,
  StoryRef,
  StoryWithCreator,
} from '../models/story.model';

export const STORIES_REPOSITORY = Symbol('StoriesRepository');

/** Data access for stories, their category and tags. Soft-deleted stories are never returned. */
export interface StoriesRepository {
  findById(id: string, tx?: Tx): Promise<Story | null>;
  /** Newest first, cursor = last story id. */
  list(filter: StoryListFilter, tx?: Tx): Promise<Page<Story>>;
  listWithCreators(filter: StoryListFilter, tx?: Tx): Promise<Page<StoryWithCreator>>;
  /** Any status (the caller decides who may see it), with its creator. */
  findWithCreator(ref: StoryRef, tx?: Tx): Promise<StoryWithCreator | null>;
  /** In the order of `ids`; missing or deleted ones are skipped. */
  findManyWithCreators(ids: string[], tx?: Tx): Promise<StoryWithCreator[]>;
  /** Published stories by active creators, newest published first. */
  listPublished(filter: PublishedFilter, tx?: Tx): Promise<StoryWithCreator[]>;
  create(input: NewStory, tx?: Tx): Promise<Story>;
  update(id: string, patch: StoryPatch, tx?: Tx): Promise<Story>;
  /** Bumps updated_at and rebuilds the search text (call after any edit). */
  touch(id: string, tx?: Tx): Promise<void>;
  /** One more distinct reader. */
  incrementReads(id: string, tx?: Tx): Promise<void>;
  setCategory(storyId: string, categoryId: string | null, tx?: Tx): Promise<void>;
  /** Replaces the story's tags; names are already normalised. */
  setTags(storyId: string, names: string[], tx?: Tx): Promise<void>;
  softDelete(id: string, tx?: Tx): Promise<void>;
  /** Ids of scheduled stories whose time has come, oldest first. */
  findDueScheduled(now: Date, limit: number, tx?: Tx): Promise<string[]>;
}
