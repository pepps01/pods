/** Domain model used by services and views. Independent of Drizzle row types. */
export interface Category {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export type NewCategory = Omit<Category, 'id'>;
export type CategoryPatch = Partial<NewCategory>;
