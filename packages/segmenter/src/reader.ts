/** Reader rules shared by web and mobile, so both advance and resume the same way. */

/** Base time plus ~60 ms per character (about 200 words a minute), between 4 and 25 seconds. */
export const READ_MS_BASE = 2000;
export const READ_MS_PER_CHAR = 60;
export const READ_MS_MIN = 4000;
export const READ_MS_MAX = 25_000;

/** How long a segment stays on screen before auto-advance moves on. */
export function readDurationMs(charCount: number): number {
  return Math.min(READ_MS_MAX, Math.max(READ_MS_MIN, READ_MS_BASE + READ_MS_PER_CHAR * Math.max(0, charCount)));
}

/** Readers prefetch this many segments ahead (PRD: next-segment time under 100 ms). */
export const PREFETCH_AHEAD = 3;

/**
 * Which segment to open. A saved position is reopened, except that a finished story whose
 * saved place is its last segment starts again from the top.
 */
export function startIndex(progress: { position: number; completed: boolean } | null | undefined, total: number): number {
  if (!progress || total <= 0) return 0;
  const at = Math.min(Math.max(progress.position, 0), total - 1);
  return progress.completed && at >= total - 1 ? 0 : at;
}

/** Rough reading time for cards: "3 min read". */
export function minutesToRead(totalChars: number): number {
  return Math.max(1, Math.round(totalChars / 1000));
}
