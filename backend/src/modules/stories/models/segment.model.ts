export interface Segment {
  /** Stable across edits, so a reader's saved position survives reordering. */
  id: string;
  storyId: string;
  position: number;
  body: string;
  linkUrl: string | null;
  /** A finished `segment` upload. */
  mediaId: string | null;
  /** Signed link to the image, filled in by services for callers allowed to see it. */
  imageUrl?: string | null;
  charCount: number;
}

/** One entry of a full ordered replace. `id` is set for segments that already exist. */
export interface SegmentDraft {
  id?: string;
  body: string;
  linkUrl?: string | null;
  mediaId?: string | null;
}
