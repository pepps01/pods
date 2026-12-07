import { describe, expect, it } from 'vitest';
import {
  checkSegments,
  readDurationMs,
  startIndex,
  hardWrap,
  joinSegments,
  mergeSegments,
  SEGMENT_MAX_CHARS,
  segmentStory,
  splitSegmentAt,
  splitSentences,
} from './index.js';

const sentence = (n: number, len = 60) => `Sentence ${n} ${'x'.repeat(len - 12 - String(n).length)}.`;

describe('segmentStory', () => {
  it('returns nothing for blank text', () => {
    expect(segmentStory('   \n\n  ')).toEqual([]);
  });

  it('keeps a short paragraph as one segment', () => {
    expect(segmentStory('The rain came early that year.')).toEqual(['The rain came early that year.']);
  });

  it('packs a long paragraph by sentences up to the target', () => {
    const para = Array.from({ length: 10 }, (_, i) => sentence(i + 1)).join(' ');
    const segs = segmentStory(para, { target: 200 });
    expect(segs.length).toBeGreaterThan(2);
    for (const s of segs) expect(s.length).toBeLessThanOrEqual(200);
    // Nothing is lost or reordered.
    expect(segs.join(' ')).toBe(para);
  });

  it('never cuts mid-sentence when a sentence fits the hard limit', () => {
    const long = `Word ${'word '.repeat(79).trim()}.`; // ~400 chars, one sentence
    const segs = segmentStory(`Short one. ${long} Another.`, { target: 220 });
    expect(segs).toContain(long);
  });

  it('hard-wraps a sentence longer than the limit at word boundaries', () => {
    const huge = 'word '.repeat(400).trim(); // ~2000 chars, no punctuation
    const segs = segmentStory(huge);
    expect(segs.length).toBe(2);
    for (const s of segs) expect(s.length).toBeLessThanOrEqual(SEGMENT_MAX_CHARS);
    expect(segs.join(' ')).toBe(huge);
  });

  it('joins consecutive short paragraphs while they fit', () => {
    const segs = segmentStory('"Hi," she said.\n\n"Hello."\n\nHe looked away.', { target: 220 });
    expect(segs).toEqual(['"Hi," she said.\n\n"Hello."\n\nHe looked away.']);
  });

  it('does not join a short paragraph onto a piece of a split paragraph', () => {
    const para = Array.from({ length: 6 }, (_, i) => sentence(i + 1)).join(' ');
    const segs = segmentStory(`${para}\n\nThe end.`, { target: 130 });
    expect(segs.at(-1)).toBe('The end.');
  });

  it('keeps single line breaks inside a paragraph (poetry)', () => {
    expect(segmentStory('Roses are red\nviolets are blue')).toEqual(['Roses are red\nviolets are blue']);
  });

  it('handles Windows line endings', () => {
    expect(segmentStory('One.\r\n\r\nTwo.', { target: 80 })).toEqual(['One.\n\nTwo.']);
  });

  it('clamps the target', () => {
    const para = Array.from({ length: 4 }, (_, i) => sentence(i + 1, 30)).join(' ');
    // target 10 is clamped to 80, so two 30-char sentences fit per segment
    expect(segmentStory(para, { target: 10 })).toHaveLength(2);
  });
});

describe('helpers', () => {
  it('splits sentences on terminal punctuation, keeping lower-case continuations', () => {
    expect(splitSentences('“Run!” she said. Why? Because… it was late. The end')).toEqual([
      '“Run!” she said.',
      'Why?',
      'Because… it was late.',
      'The end',
    ]);
  });

  it('hardWrap leaves short text alone', () => {
    expect(hardWrap('hello', 10)).toEqual(['hello']);
  });

  it('splitSegmentAt trims and refuses empty halves', () => {
    expect(splitSegmentAt('Hello there. General.', 12)).toEqual(['Hello there.', 'General.']);
    expect(splitSegmentAt('Hello', 0)).toBeNull();
  });

  it('merge and join use paragraph breaks', () => {
    expect(mergeSegments('a ', ' b')).toBe('a\n\nb');
    expect(joinSegments(['a', 'b'])).toBe('a\n\nb');
  });

  it('checkSegments reports every problem', () => {
    expect(checkSegments(['ok'])).toEqual([]);
    expect(checkSegments(['', 'x'.repeat(1201)])).toEqual([
      { kind: 'empty', index: 0 },
      { kind: 'too_long', index: 1, length: 1201 },
    ]);
    expect(checkSegments(Array(201).fill('x'))[0]).toEqual({ kind: 'too_many', count: 201 });
  });
});

describe('reader helpers', () => {
  it('scales the duration with length, within bounds', () => {
    expect(readDurationMs(0)).toBe(4000);
    expect(readDurationMs(220)).toBe(2000 + 220 * 60);
    expect(readDurationMs(1200)).toBe(25_000);
  });
  it('resumes at the saved place, restarting finished stories', () => {
    expect(startIndex(null, 5)).toBe(0);
    expect(startIndex({ position: 2, completed: false }, 5)).toBe(2);
    expect(startIndex({ position: 9, completed: false }, 5)).toBe(4);
    expect(startIndex({ position: 4, completed: true }, 5)).toBe(0);
    expect(startIndex({ position: 1, completed: true }, 5)).toBe(1);
  });
});
