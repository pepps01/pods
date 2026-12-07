import { CategoryListResponse, CategoryResponse } from '@pods/contracts';
import type { Category } from '../models/category.model';

/** View: Model → response contract. Internal fields (sortOrder) stay server-side. */
export const toCategoryView = (c: Category): CategoryResponse =>
  CategoryResponse.parse({ id: c.id, name: c.name, slug: c.slug });

export const toCategoryListView = (items: Category[]): CategoryListResponse =>
  CategoryListResponse.parse({ items: items.map(toCategoryView) });
