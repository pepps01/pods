import { ValidationError } from './app-error';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opaque page cursors. Time-ordered lists use "<iso time>|<uuid>" (stable while new items
 * arrive); ranked lists (trending, search) use "o<offset>".
 */
export const encodeKeyset = (at: Date, id: string) => `${at.toISOString()}|${id}`;

export function decodeKeyset(cursor: string | undefined): { at: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const [iso, id] = cursor.split('|');
  const at = new Date(iso ?? '');
  if (!id || !UUID.test(id) || Number.isNaN(at.getTime())) throw new ValidationError({ cursor: ['Invalid cursor'] });
  return { at, id };
}

export const encodeOffset = (offset: number) => `o${offset}`;

export function decodeOffset(cursor: string | undefined): number {
  if (!cursor) return 0;
  const m = /^o(\d{1,6})$/.exec(cursor);
  if (!m) throw new ValidationError({ cursor: ['Invalid cursor'] });
  return Number(m[1]);
}
