import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../../platform/db/tx';
import { ConflictError, NotFoundError } from '../../../platform/http/app-error';
import type { Category, CategoryPatch, NewCategory } from '../models/category.model';
import {
  CATEGORIES_REPOSITORY,
  type CategoriesRepository,
  DuplicateSlugError,
} from '../repositories/categories.repository';

const slugTaken = () => new ConflictError('slug_taken', 'Another category already uses this slug');

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(CATEGORIES_REPOSITORY) private readonly categories: CategoriesRepository,
  ) {}

  list(): Promise<Category[]> {
    return this.categories.listAll();
  }

  async getBySlug(slug: string): Promise<Category> {
    const category = await this.categories.findBySlug(slug.toLowerCase());
    if (!category) throw new NotFoundError('category');
    return category;
  }

  async getById(id: string, tx?: Tx): Promise<Category> {
    const category = await this.categories.findById(id, tx);
    if (!category) throw new NotFoundError('category');
    return category;
  }

  async create(input: NewCategory, tx?: Tx): Promise<Category> {
    try {
      return await this.categories.create(input, tx);
    } catch (e) {
      throw e instanceof DuplicateSlugError ? slugTaken() : e;
    }
  }

  async update(id: string, patch: CategoryPatch, tx?: Tx): Promise<Category> {
    await this.getById(id, tx);
    try {
      return await this.categories.update(id, patch, tx);
    } catch (e) {
      throw e instanceof DuplicateSlugError ? slugTaken() : e;
    }
  }

  async delete(id: string, tx?: Tx): Promise<Category> {
    const existing = await this.getById(id, tx);
    // M2 adds story_categories; deleting a category in use will then need a reassignment step.
    await this.categories.delete(id, tx);
    return existing;
  }
}
