import { z } from 'zod';

export const CategoryResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
});
export type CategoryResponse = z.infer<typeof CategoryResponse>;

export const CategoryListResponse = z.object({ items: z.array(CategoryResponse) });
export type CategoryListResponse = z.infer<typeof CategoryListResponse>;
