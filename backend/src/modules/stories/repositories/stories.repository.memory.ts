import { uuidv7 } from 'uuidv7';
import type {
  NewStory,
  Page,
  PublishedFilter,
  Story,
  StoryCategoryRef,
  StoryCreator,
  StoryListFilter,
  StoryPatch,
  StoryRef,
  StoryWithCreator,
} from '../models/story.model';
import type { SegmentsRepository } from './segments.repository';
import type { StoriesRepository } from './stories.repository';

type Row = Omit<Story, 'category' | 'tags' | 'segmentCount'> & {
  categoryId: string | null;
  tags: string[];
  deleted: boolean;
};

/** In-memory fake for service tests. Segment counts come from the paired segments fake. */
export class InMemoryStoriesRepository implements StoriesRepository {
  readonly rows: Row[] = [];

  constructor(
    private readonly segments: SegmentsRepository,
    private readonly categories: StoryCategoryRef[] = [],
    private readonly creators: StoryCreator[] = [],
  ) {}

  private async toModel(r: Row): Promise<Story> {
    const { categoryId, deleted, ...rest } = r;
    void deleted;
    return {
      ...rest,
      tags: [...r.tags].sort(),
      category: this.categories.find((c) => c.id === categoryId) ?? null,
      segmentCount: (await this.segments.listByStory(r.id)).length,
    };
  }

  private live(id: string) {
    return this.rows.find((r) => r.id === id && !r.deleted);
  }

  private filtered(f: StoryListFilter) {
    return this.rows
      .filter((r) => !r.deleted)
      .filter((r) => !f.creatorId || r.creatorId === f.creatorId)
      .filter((r) => !f.status || r.status === f.status)
      .filter((r) => !f.q || r.title.toLowerCase().includes(f.q.toLowerCase()))
      .filter((r) => !f.cursor || r.id < f.cursor)
      .sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  async findById(id: string) {
    const r = this.live(id);
    return r ? this.toModel(r) : null;
  }

  async list(f: StoryListFilter): Promise<Page<Story>> {
    const rows = this.filtered(f);
    const items = await Promise.all(rows.slice(0, f.limit).map((r) => this.toModel(r)));
    return { items, nextCursor: rows.length > f.limit ? items[items.length - 1]!.id : null };
  }

  private withCreator = (s: Story): StoryWithCreator => ({
    ...s,
    creator: this.creators.find((c) => c.id === s.creatorId) ?? { id: s.creatorId, username: 'unknown', displayName: 'Unknown' },
  });

  async listWithCreators(f: StoryListFilter): Promise<Page<StoryWithCreator>> {
    const page = await this.list(f);
    return { ...page, items: page.items.map(this.withCreator) };
  }

  async findWithCreator(ref: StoryRef) {
    const r = this.rows.find((x) => !x.deleted && ('id' in ref ? x.id === ref.id : x.slug === ref.slug));
    return r ? this.withCreator(await this.toModel(r)) : null;
  }

  async findManyWithCreators(ids: string[]) {
    const out: StoryWithCreator[] = [];
    for (const id of ids) {
      const r = this.live(id);
      if (r) out.push(this.withCreator(await this.toModel(r)));
    }
    return out;
  }

  async listPublished(f: PublishedFilter) {
    const key = (r: { publishedAt: Date | null; id: string }) => `${r.publishedAt!.toISOString()}|${r.id}`;
    const rows = this.rows
      .filter((r) => !r.deleted && r.status === 'published' && r.publishedAt)
      .filter((r) => !f.creatorId || r.creatorId === f.creatorId)
      .filter((r) => !f.excludeIds?.includes(r.id))
      .filter((r) => !f.after || key(r) < key(f.after))
      .sort((a, b) => (key(a) < key(b) ? 1 : -1))
      .slice(0, f.limit);
    return Promise.all(rows.map(async (r) => this.withCreator(await this.toModel(r))));
  }

  async create(input: NewStory) {
    const now = new Date();
    const row: Row = {
      id: uuidv7(),
      creatorId: input.creatorId,
      title: input.title,
      slug: null,
      coverColor: '#1F3A5F',
      coverMediaId: null,
      status: 'draft',
      categoryId: null,
      tags: [],
      scheduledAt: null,
      publishedAt: null,
      readsCount: 0,
      likesCount: 0,
      commentsCount: 0,
      access: 'free',
      priceMinor: null,
      currency: 'NGN',
      freeSegments: 0,
      createdAt: now,
      updatedAt: now,
      deleted: false,
    };
    this.rows.push(row);
    return this.toModel(row);
  }

  async update(id: string, patch: StoryPatch) {
    const r = this.rows.find((x) => x.id === id)!;
    // Like Drizzle's .set(), undefined fields are left alone.
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(r, defined, { updatedAt: new Date() });
    return this.toModel(r);
  }

  async touch(id: string) {
    this.rows.find((x) => x.id === id)!.updatedAt = new Date();
  }

  async incrementReads(id: string) {
    this.rows.find((x) => x.id === id)!.readsCount++;
  }

  async setCategory(storyId: string, categoryId: string | null) {
    this.rows.find((x) => x.id === storyId)!.categoryId = categoryId;
  }

  async setTags(storyId: string, names: string[]) {
    this.rows.find((x) => x.id === storyId)!.tags = [...names];
  }

  async softDelete(id: string) {
    this.rows.find((x) => x.id === id)!.deleted = true;
  }

  async findDueScheduled(now: Date, limit: number) {
    return this.rows
      .filter((r) => !r.deleted && r.status === 'scheduled' && r.scheduledAt && r.scheduledAt <= now)
      .slice(0, limit)
      .map((r) => r.id);
  }
}
