/**
 * Story splitter (PRD §5 "Create"): breaks a story into short screens at paragraph and
 * sentence boundaries, aiming at `target` characters per segment. The same code runs live
 * in the editor and on the server, so what the writer sees is what gets stored.
 *
 * Lengths are UTF-16 code units (`string.length`), matching the API's validation.
 */

/** Hard limits from PRD §7. The API rejects anything outside them. */
export const SEGMENT_MAX_CHARS = 1200;
export const STORY_MAX_SEGMENTS = 200;
export const SEGMENT_TARGET_DEFAULT = 220;
export const SEGMENT_TARGET_MIN = 80;
export const SEGMENT_TARGET_MAX = 600;

export interface SegmentOptions {
  /** Preferred characters per segment. Clamped to 80–600. Default 220. */
  target?: number;
}

const clampTarget = (t: number | undefined) =>
  Math.min(SEGMENT_TARGET_MAX, Math.max(SEGMENT_TARGET_MIN, Math.round(t ?? SEGMENT_TARGET_DEFAULT)));

/** Normalises line endings and trims trailing spaces on each line. */
export function normalizeText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** Paragraphs are separated by one or more blank lines. Single newlines stay inside a paragraph. */
export function splitParagraphs(text: string): string[] {
  return normalizeText(text)
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Sentences end with . ! ? or … (optionally followed by closing quotes or brackets) and
 * then whitespace. Abbreviations like "Mr." can split early; writers fix those with merge.
 */
export function splitSentences(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)|[.!?…]+["'”’)\]]*/g) ?? [paragraph];
  const out: string[] = [];
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    // Stray punctuation belongs to the previous sentence, and a fragment starting in lower case
    // continues it ("“Run!” she said.", "Wait… then what?").
    if (out.length && !/[\p{L}\p{N}]/u.test(s)) out[out.length - 1] += s;
    else if (out.length && /^\p{Ll}/u.test(s)) out[out.length - 1] += ` ${s}`;
    else out.push(s);
  }
  return out;
}

/** Splits text longer than `limit` at word boundaries (or mid-word for a single huge word). */
export function hardWrap(text: string, limit = SEGMENT_MAX_CHARS): string[] {
  const out: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    let cut = rest.lastIndexOf(' ', limit);
    if (cut < limit * 0.5) cut = limit;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Splits a story into segments.
 *
 * 1. Paragraphs longer than the target are packed sentence by sentence up to the target.
 *    A single sentence longer than the target stays whole unless it exceeds the hard limit.
 * 2. Consecutive short paragraphs are joined (with a blank line) while they fit the target,
 *    so a run of one-line dialogue doesn't become a run of near-empty screens.
 */
export function segmentStory(text: string, opts: SegmentOptions = {}): string[] {
  const target = clampTarget(opts.target);
  const pieces: { text: string; whole: boolean }[] = [];

  for (const para of splitParagraphs(text)) {
    if (para.length <= target) {
      pieces.push({ text: para, whole: true });
      continue;
    }
    let cur = '';
    for (const sentence of splitSentences(para)) {
      if (!cur) cur = sentence;
      else if (cur.length + 1 + sentence.length <= target) cur += ` ${sentence}`;
      else {
        pieces.push(...hardWrap(cur).map((t) => ({ text: t, whole: false })));
        cur = sentence;
      }
    }
    if (cur) pieces.push(...hardWrap(cur).map((t) => ({ text: t, whole: false })));
  }

  // Join whole short paragraphs that sit next to each other.
  const segments: string[] = [];
  let joinable = false;
  for (const p of pieces) {
    const last = segments[segments.length - 1];
    if (p.whole && joinable && last !== undefined && last.length + 2 + p.text.length <= target) {
      segments[segments.length - 1] = `${last}\n\n${p.text}`;
    } else {
      segments.push(p.text);
    }
    joinable = p.whole;
  }
  return segments;
}

/** Splits one segment at a character index, trimming both halves. Returns null if a half is empty. */
export function splitSegmentAt(body: string, index: number): [string, string] | null {
  const a = body.slice(0, index).trim();
  const b = body.slice(index).trim();
  return a && b ? [a, b] : null;
}

/** Joins two segments as separate paragraphs. */
export function mergeSegments(a: string, b: string): string {
  return `${a.trim()}\n\n${b.trim()}`;
}

/** Joins segments back into one text (for "edit as one text"). */
export function joinSegments(segments: string[]): string {
  return segments.map((s) => s.trim()).join('\n\n');
}

export type SegmentProblem =
  | { kind: 'empty'; index: number }
  | { kind: 'too_long'; index: number; length: number }
  | { kind: 'too_many'; count: number };

/** Checks the PRD §7 limits. Returns every problem, or an empty array when the story is valid. */
export function checkSegments(segments: string[]): SegmentProblem[] {
  const problems: SegmentProblem[] = [];
  if (segments.length > STORY_MAX_SEGMENTS) problems.push({ kind: 'too_many', count: segments.length });
  segments.forEach((s, index) => {
    if (!s.trim()) problems.push({ kind: 'empty', index });
    else if (s.length > SEGMENT_MAX_CHARS) problems.push({ kind: 'too_long', index, length: s.length });
  });
  return problems;
}
export * from './reader.js';
