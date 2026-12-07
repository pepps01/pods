import { uuidv7 } from 'uuidv7';
import type { Category, CategoryPatch, NewCategory } from '../models/category.model';
import { type CategoriesRepository, DuplicateSlugError } from './categories.repository';

/** In-memory fake for service and controller tests (no database needed). */
export class InMemoryCategoriesRepository implements CategoriesRepository {
  constructor(private items: Category[] = []) {}

  async listAll(): Promise<Category[]> {
    return [...this.items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  async findById(id: string) {
    return this.items.find((c) => c.id === id) ?? null;
  }

  async findBySlug(slug: string): Promise<Category | null> {
    return this.items.find((c) => c.slug === slug) ?? null;
  }

  async create(input: NewCategory): Promise<Category> {
    if (this.items.some((c) => c.slug === input.slug)) throw new DuplicateSlugError();
    const c = { id: uuidv7(), ...input };
    this.items.push(c);
    return c;
  }

  async update(id: string, patch: CategoryPatch): Promise<Category> {
    if (patch.slug && this.items.some((c) => c.slug === patch.slug && c.id !== id)) throw new DuplicateSlugError();
    const i = this.items.findIndex((c) => c.id === id);
    this.items[i] = { ...this.items[i]!, ...patch };
    return this.items[i]!;
  }

  async delete(id: string) {
    this.items = this.items.filter((c) => c.id !== id);
  }
}
