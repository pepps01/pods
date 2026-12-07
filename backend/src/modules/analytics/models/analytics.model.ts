export type AnalyticsEventName = 'story_open' | 'segment_view' | 'story_complete' | 'paywall_view';

export interface NewAnalyticsEvent {
  userId: string | null;
  anonId: string;
  event: AnalyticsEventName;
  storyId: string;
  segmentPosition: number | null;
  occurredAt: Date;
}

export interface StoryStatsRecord {
  opens: number;
  readers: number;
  completions: number;
  paywallViews: number;
  unlocks: number;
  /** Readers per segment position. */
  reached: { position: number; readers: number }[];
  daily: { day: string; readers: number }[];
}

/** Client clocks are trusted only within a day; otherwise the server time is used. */
export const eventTime = (claimed: Date | null, now: Date) =>
  claimed && Math.abs(claimed.getTime() - now.getTime()) <= 86_400_000 ? claimed : now;

/** Turns sparse per-position counts into one entry per segment (0 where nobody got that far). */
export const reachedBySegment = (rows: { position: number; readers: number }[], segmentCount: number): number[] => {
  const out = new Array<number>(segmentCount).fill(0);
  for (const r of rows) if (r.position >= 0 && r.position < segmentCount) out[r.position] = r.readers;
  return out;
};

/** Fills days with no readers so charts have no gaps. Oldest first. */
export const fillDays = (rows: { day: string; readers: number }[], days: number, now: Date) => {
  const by = new Map(rows.map((r) => [r.day, r.readers]));
  const out: { day: string; readers: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day, readers: by.get(day) ?? 0 });
  }
  return out;
};
