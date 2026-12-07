import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { categories, type CategoryRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import { isUniqueViolation } from '../../../platform/db/pg-errors';
import type { Tx } from '../../../platform/db/tx';
import type { Category, CategoryPatch, NewCategory } from '../models/category.model';
import { type CategoriesRepository, DuplicateSlugError } from './categories.repository';

const toModel = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  slug: r.slug,
  sortOrder: r.sortOrder,
});

const mapDuplicate = (e: unknown): never => {
  if (isUniqueViolation(e, 'categories_slug_uq')) throw new DuplicateSlugError();
  throw e;
};

@Injectable()
export class DrizzleCategoriesRepository implements CategoriesRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async listAll(tx?: Tx): Promise<Category[]> {
    const rows = await executor(this.db, tx)
      .select()
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name));
    return rows.map(toModel);
  }

  async findById(id: string, tx?: Tx): Promise<Category | null> {
    const [row] = await executor(this.db, tx).select().from(categories).where(eq(categories.id, id)).limit(1);
    return row ? toModel(row) : null;
  }

  async findBySlug(slug: string, tx?: Tx): Promise<Category | null> {
    const [row] = await executor(this.db, tx)
      .select()
      .from(categories)
      .where(eq(categories.slug, slug))
      .limit(1);
    return row ? toModel(row) : null;
  }

  async create(input: NewCategory, tx?: Tx): Promise<Category> {
    const [row] = await executor(this.db, tx).insert(categories).values(input).returning().catch(mapDuplicate);
    return toModel(row!);
  }

  async update(id: string, patch: CategoryPatch, tx?: Tx): Promise<Category> {
    const [row] = await executor(this.db, tx)
      .update(categories)
      .set(patch)
      .where(eq(categories.id, id))
      .returning()
      .catch(mapDuplicate);
    return toModel(row!);
  }

  async delete(id: string, tx?: Tx): Promise<void> {
    await executor(this.db, tx).delete(categories).where(eq(categories.id, id));
  }
}
