/** Where one reader is in one story. */
export interface ReadingRecord {
  id: string;
  userId: string;
  storyId: string;
  segmentId: string;
  /** Position of that segment when it was saved; the fallback if the segment is deleted later. */
  position: number;
  completedAt: Date | null;
  startedAt: Date;
  lastReadAt: Date;
}

export interface ProgressWrite {
  userId: string;
  storyId: string;
  segmentId: string;
  position: number;
  /** True when this segment is the story's last one. Once finished, a story stays finished. */
  finished: boolean;
  at: Date;
}

export interface HistoryFilter {
  userId: string;
  /** Only stories not finished yet ("Continue reading"). */
  unfinishedOnly: boolean;
  after?: { lastReadAt: Date; id: string };
  limit: number;
}
