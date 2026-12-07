import type { Tx } from '../../../platform/db/tx';
import type { Category, CategoryPatch, NewCategory } from '../models/category.model';

export const CATEGORIES_REPOSITORY = Symbol('CategoriesRepository');

export class DuplicateSlugError extends Error {
  constructor() {
    super('duplicate category slug');
  }
}

/** Data access for categories. Services depend on this interface, never on Drizzle. */
export interface CategoriesRepository {
  listAll(tx?: Tx): Promise<Category[]>;
  findById(id: string, tx?: Tx): Promise<Category | null>;
  findBySlug(slug: string, tx?: Tx): Promise<Category | null>;
  /** Throws DuplicateSlugError when the slug is taken. */
  create(input: NewCategory, tx?: Tx): Promise<Category>;
  /** Throws DuplicateSlugError when the new slug is taken. */
  update(id: string, patch: CategoryPatch, tx?: Tx): Promise<Category>;
  delete(id: string, tx?: Tx): Promise<void>;
}
