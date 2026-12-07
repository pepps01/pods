import { z } from 'zod';

/** Every error response has this body. `fields` carries per-field validation messages. */
export const ErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.array(z.string())).optional(),
  }),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** Cursor pagination query: `?cursor=&limit=`. Feeds never use offsets. */
export const CursorQuery = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type CursorQuery = z.infer<typeof CursorQuery>;

/** Builds a page schema around an item schema. `nextCursor` is null on the last page. */
export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: z.string().nullable() });

export const Uuid = z.uuid();

/**
 * Money crosses the wire as a string of minor units (kobo) plus an ISO currency,
 * so it never passes through a JS float.
 */
export const Money = z.object({
  amountMinor: z.string().regex(/^-?\d+$/, 'integer minor units'),
  currency: z.string().length(3),
});
export type Money = z.infer<typeof Money>;
