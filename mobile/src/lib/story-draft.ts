import { ApiError } from '@pods/api-client';
import type { StoryStatus, StudioStory, StudioStoryDetail } from '@pods/contracts';
import { checkSegments, SEGMENT_MAX_CHARS, segmentStory } from '@pods/segmenter';
import { coverColors } from '@pods/tokens';
import { useEffect, useRef, useState } from 'react';
import { api } from './api';

export type Seg = {
  key: string;
  id?: string;
  body: string;
  linkUrl: string | null;
  mediaId?: string | null;
  /** Display only: a signed link from the API, or the local file after upload. */
  imageUrl?: string | null;
};
export type Meta = { title: string; coverColor: string; categoryId: string | null; tags: string[] };
export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

let keySeq = 0;
export const newKey = () => `seg-${++keySeq}`;

export const errorText = (e: unknown) =>
  e instanceof ApiError
    ? [e.message, ...Object.values(e.fields ?? {}).flat()].join('\n')
    : 'Could not reach Pods. Your changes are kept on this phone; we will retry.';

/**
 * Draft state with debounced autosave, the same rules as the web editor: a new story is
 * created on the first save, existing segments keep their server ids, and a save that is
 * already running is never overlapped.
 */
export function useStoryDraft(initial: StudioStoryDetail | null) {
  const [storyId, setStoryId] = useState<string | null>(initial?.id ?? null);
  const [status, setStatus] = useState<StoryStatus>(initial?.status ?? 'draft');
  const [scheduledAt, setScheduledAt] = useState<string | null>(initial?.scheduledAt ?? null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initial?.publishedAt ?? null);
  const [slug, setSlug] = useState<string | null>(initial?.slug ?? null);
  const [meta, setMeta] = useState<Meta>({
    title: initial?.title ?? '',
    coverColor: initial?.coverColor ?? coverColors[0],
    categoryId: initial?.category?.id ?? null,
    tags: initial?.tags ?? [],
  });
  const [segs, setSegs] = useState<Seg[]>(() =>
    (initial?.segments ?? []).map((s) => ({ key: newKey(), id: s.id, body: s.body, linkUrl: s.linkUrl, mediaId: s.mediaId, imageUrl: s.imageUrl })),
  );
  const [save, setSave] = useState<SaveState>('idle');
  const [error, setError] = useState<string | null>(null);

  const latest = useRef({ storyId, meta, segs });
  useEffect(() => {
    latest.current = { storyId: latest.current.storyId ?? storyId, meta, segs };
  });
  const revs = useRef({ meta: 0, segs: 0, savedMeta: 0, savedSegs: 0 });
  const keyIds = useRef(new Map<string, string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef<Promise<boolean> | null>(null);

  const isDirty = () => revs.current.meta !== revs.current.savedMeta || revs.current.segs !== revs.current.savedSegs;

  const applyStory = (s: StudioStory) => {
    setStatus(s.status);
    setScheduledAt(s.scheduledAt);
    setPublishedAt(s.publishedAt);
    setSlug(s.slug);
  };

  const assignIds = (sent: Seg[], returned: { id: string }[]) => {
    sent.forEach((s, i) => returned[i] && keyIds.current.set(s.key, returned[i]!.id));
    setSegs((prev) => prev.map((s) => (keyIds.current.has(s.key) ? { ...s, id: keyIds.current.get(s.key) } : s)));
  };

  const doSave = async (): Promise<boolean> => {
    const { meta: m, segs: all } = latest.current;
    const mRev = revs.current.meta;
    const sRev = revs.current.segs;
    const sending = all.filter((s) => s.body.trim());
    const issue = checkSegments(sending.map((s) => s.body))[0];
    if (issue) {
      setSave('error');
      setError(
        issue.kind === 'too_many'
          ? 'A story can have up to 200 segments. Merge some to save.'
          : `Segment ${(issue.kind === 'too_long' || issue.kind === 'empty' ? issue.index : 0) + 1} is over ${SEGMENT_MAX_CHARS} characters. Shorten or split it to save.`,
      );
      return false;
    }
    const input = sending.map((s) => ({ id: s.id ?? keyIds.current.get(s.key), body: s.body.trim(), linkUrl: s.linkUrl || null, mediaId: s.mediaId ?? null }));
    setSave('saving');
    try {
      let id = latest.current.storyId;
      if (!id) {
        if (!m.title.trim() && !sending.length) {
          revs.current.savedMeta = mRev;
          revs.current.savedSegs = sRev;
          setSave('idle');
          return true;
        }
        const created = await api.stories.create({ title: m.title, segments: input });
        id = created.id;
        latest.current.storyId = id;
        setStoryId(id);
        applyStory(created);
        assignIds(sending, created.segments);
        if (m.coverColor !== coverColors[0] || m.categoryId || m.tags.length) {
          await api.stories.update(id, { coverColor: m.coverColor, categoryId: m.categoryId, tags: m.tags });
        }
      } else {
        if (mRev !== revs.current.savedMeta) {
          applyStory(await api.stories.update(id, m));
        }
        if (sRev !== revs.current.savedSegs) {
          assignIds(sending, (await api.stories.replaceSegments(id, input)).segments);
        }
      }
      revs.current.savedMeta = mRev;
      revs.current.savedSegs = sRev;
      setError(null);
      if (isDirty()) schedule();
      else setSave('saved');
      return true;
    } catch (e) {
      setSave('error');
      setError(errorText(e));
      return false;
    }
  };

  const flush = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    if (!isDirty()) return true;
    inflight.current = doSave();
    try {
      return await inflight.current;
    } finally {
      inflight.current = null;
    }
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });

  function schedule() {
    setSave('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), 1500);
  }

  // Leaving the editor saves whatever is pending instead of dropping it.
  useEffect(
    () => () => {
      void flushRef.current();
    },
    [],
  );

  const changeMeta = (patch: Partial<Meta>) => {
    setMeta((m) => ({ ...m, ...patch }));
    revs.current.meta++;
    schedule();
  };

  const changeSegs = (next: Seg[] | ((prev: Seg[]) => Seg[])) => {
    setSegs(next);
    revs.current.segs++;
    schedule();
  };

  /** Re-splits text, reusing ids of segments whose text did not change. */
  const resplit = (text: string, target?: number) => {
    const pool = new Map<string, Seg[]>();
    for (const sg of latest.current.segs) pool.set(sg.body.trim(), [...(pool.get(sg.body.trim()) ?? []), sg]);
    changeSegs(
      segmentStory(text, { target }).map((body): Seg => {
        const old = pool.get(body)?.shift();
        return old ? { ...old, body } : { key: newKey(), body, linkUrl: null };
      }),
    );
  };

  return {
    storyId,
    status,
    scheduledAt,
    publishedAt,
    slug,
    meta,
    segs,
    save,
    error,
    setError,
    applyStory,
    changeMeta,
    changeSegs,
    resplit,
    flush,
    isDirty,
    /** Stops pending saves (after the story was deleted). */
    discard: () => {
      clearTimeout(timer.current);
      revs.current.savedMeta = revs.current.meta;
      revs.current.savedSegs = revs.current.segs;
    },
  };
}
