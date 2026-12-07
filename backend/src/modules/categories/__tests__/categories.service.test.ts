import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../../platform/http/app-error';
import { InMemoryCategoriesRepository } from '../repositories/categories.repository.memory';
import { CategoriesService } from '../services/categories.service';

const fiction = { id: '0193a1b2-0000-7000-8000-000000000001', name: 'Fiction', slug: 'fiction', sortOrder: 1 };
const essay = { id: '0193a1b2-0000-7000-8000-000000000002', name: 'Essay', slug: 'essay', sortOrder: 0 };

describe('CategoriesService', () => {
  const service = new CategoriesService(new InMemoryCategoriesRepository([fiction, essay]));

  it('lists categories in sort order', async () => {
    expect((await service.list()).map((c) => c.slug)).toEqual(['essay', 'fiction']);
  });

  it('finds a category by slug, case-insensitively', async () => {
    expect(await service.getBySlug('Fiction')).toEqual(fiction);
  });

  it('throws NotFoundError for an unknown slug', async () => {
    await expect(service.getBySlug('nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});
