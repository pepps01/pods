'use client';

import { ApiError } from '@pods/api-client';
import type { CategoryResponse, StoryStatus, StudioStory, StudioStoryDetail } from '@pods/contracts';
import {
  checkSegments,
  joinSegments,
  mergeSegments,
  SEGMENT_MAX_CHARS,
  SEGMENT_TARGET_DEFAULT,
  SEGMENT_TARGET_MAX,
  SEGMENT_TARGET_MIN,
  segmentStory,
  splitSegmentAt,
} from '@pods/segmenter';
import { coverColors } from '@pods/tokens';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { IMAGE_ACCEPT, type ImageType, imageProblem, mediaSrc } from '@/lib/media';
import { formatDateTime, formatTime } from '@/lib/format';
import { PricingPanel } from './pricing-panel';
import { StoryPreview } from './story-preview';
import { StatusBadge } from './studio-ui';

type Seg = {
  key: string;
  id?: string;
  body: string;
  linkUrl: string | null;
  showLink?: boolean;
  mediaId?: string | null;
  /** For display only: a signed link from the API, or a local preview after upload. */
  imageUrl?: string | null;
};
type Meta = { title: string; coverColor: string; categoryId: string | null; tags: string[] };
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
type Problem = { message: string; fields?: Record<string, string[]> };

const DEFAULT_COVER = coverColors[0];
const MAX_TAGS = 5;
const TAG_RE = /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u;

let keySeq = 0;
const newKey = () => `seg-${++keySeq}`;

const problemOf = (e: unknown): Problem =>
  e instanceof ApiError
    ? { message: e.message, fields: e.fields }
    : { message: 'Could not reach Pods. Your changes are kept here; we will retry.' };

const pad = (n: number) => String(n).padStart(2, '0');
/** A Date as the value of <input type="datetime-local"> in the viewer's time zone. */
const toLocalInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function StoryEditor({
  initial,
  categories,
}: {
  initial: StudioStoryDetail | null;
  categories: CategoryResponse[];
}) {
  const router = useRouter();

  // ── Story state ────────────────────────────────────────────────────────
  const [storyId, setStoryId] = useState<string | null>(initial?.id ?? null);
  const [status, setStatus] = useState<StoryStatus>(initial?.status ?? 'draft');
  const [scheduledAt, setScheduledAt] = useState<string | null>(initial?.scheduledAt ?? null);
  const [publishedAt, setPublishedAt] = useState<string | null>(initial?.publishedAt ?? null);
  const [slug, setSlug] = useState<string | null>(initial?.slug ?? null);
  const [copied, setCopied] = useState(false);
  const [meta, setMeta] = useState<Meta>({
    title: initial?.title ?? '',
    coverColor: initial?.coverColor ?? DEFAULT_COVER,
    categoryId: initial?.category?.id ?? null,
    tags: initial?.tags ?? [],
  });
  const [segs, setSegs] = useState<Seg[]>(() =>
    (initial?.segments ?? []).map((s) => ({ key: newKey(), id: s.id, body: s.body, linkUrl: s.linkUrl, mediaId: s.mediaId, imageUrl: s.imageUrl })),
  );

  // ── Editing UI ─────────────────────────────────────────────────────────
  const [mode, setMode] = useState<'compose' | 'segments'>(initial?.segments.length ? 'segments' : 'compose');
  const [composeText, setComposeText] = useState(() => joinSegments((initial?.segments ?? []).map((s) => s.body)));
  const [target, setTarget] = useState(SEGMENT_TARGET_DEFAULT);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [tagDraft, setTagDraft] = useState('');
  const [tagError, setTagError] = useState<string | null>(null);

  // ── Saving ─────────────────────────────────────────────────────────────
  const [save, setSave] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | 'publish' | 'schedule' | 'unpublish' | 'delete'>(null);
  const [scheduling, setScheduling] = useState(false);
  const [scheduleValue, setScheduleValue] = useState('');
  const [scheduleMin, setScheduleMin] = useState('');

  // Latest values for the async save loop (state captured in closures would be stale).
  const latest = useRef({ storyId, meta, segs });
  const metaRev = useRef(0);
  const segRev = useRef(0);
  const savedMetaRev = useRef(0);
  const savedSegRev = useRef(0);
  /** Server ids by client key, so a save that starts before React re-renders still sends them. */
  const keyIds = useRef(new Map<string, string>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef<Promise<boolean> | null>(null);
  const textareas = useRef(new Map<string, HTMLTextAreaElement>());
  const cursors = useRef(new Map<string, number>());

  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const scheduleSave = () => {
    setSave('dirty');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flushRef.current(), 1200);
  };

  const isDirty = () => metaRev.current !== savedMetaRev.current || segRev.current !== savedSegRev.current;
  const idOf = (s: Seg) => s.id ?? keyIds.current.get(s.key);

  const applyStory = (s: StudioStory) => {
    setStatus(s.status);
    setScheduledAt(s.scheduledAt);
    setPublishedAt(s.publishedAt);
    setSlug(s.slug);
  };

  const assignIds = (sent: Seg[], returned: { id: string }[]) => {
    const byKey = new Map<string, string>();
    sent.forEach((s, i) => {
      const id = returned[i]?.id;
      if (id) {
        byKey.set(s.key, id);
        keyIds.current.set(s.key, id);
      }
    });
    setSegs((prev) => prev.map((s) => (byKey.has(s.key) ? { ...s, id: byKey.get(s.key) } : s)));
  };

  const doSave = async (): Promise<boolean> => {
    const { meta: m, segs: all } = latest.current;
    const mRev = metaRev.current;
    const sRev = segRev.current;
    const sending = all.filter((s) => s.body.trim());
    const issues = checkSegments(sending.map((s) => s.body));
    if (issues.length) {
      const first = issues[0]!;
      setSave('error');
      setProblem({
        message:
          first.kind === 'too_many'
            ? `A story can have up to 200 segments (this one has ${first.count}). Merge some to save.`
            : `Segment ${('index' in first ? first.index : 0) + 1} is over ${SEGMENT_MAX_CHARS.toLocaleString()} characters. Shorten or split it to save.`,
      });
      return false;
    }
    const input = sending.map((s) => ({ id: idOf(s), body: s.body.trim(), linkUrl: s.linkUrl || null, mediaId: s.mediaId ?? null }));

    setSave('saving');
    try {
      let id = latest.current.storyId;
      if (!id) {
        if (!m.title.trim() && !sending.length) {
          savedMetaRev.current = mRev;
          savedSegRev.current = sRev;
          setSave('idle');
          return true;
        }
        const created = await browserApi.stories.create({ title: m.title, segments: input });
        id = created.id;
        latest.current.storyId = id;
        setStoryId(id);
        applyStory(created);
        assignIds(sending, created.segments);
        // Keep editing in place; only the address changes, so a reload opens this draft.
        window.history.replaceState(null, '', `/studio/${id}`);
        if (m.coverColor !== DEFAULT_COVER || m.categoryId || m.tags.length) {
          await browserApi.stories.update(id, { coverColor: m.coverColor, categoryId: m.categoryId, tags: m.tags });
        }
      } else {
        if (mRev !== savedMetaRev.current) {
          applyStory(
            await browserApi.stories.update(id, {
              title: m.title,
              coverColor: m.coverColor,
              categoryId: m.categoryId,
              tags: m.tags,
            }),
          );
        }
        if (sRev !== savedSegRev.current) {
          const r = await browserApi.stories.replaceSegments(id, input);
          assignIds(sending, r.segments);
        }
      }
      savedMetaRev.current = mRev;
      savedSegRev.current = sRev;
      setSavedAt(new Date());
      setProblem(null);
      if (isDirty()) scheduleSave();
      else setSave('saved');
      return true;
    } catch (e) {
      setSave('error');
      setProblem(problemOf(e));
      return false;
    }
  };

  /** Saves now (waiting for any save already running). Resolves false if it failed. */
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    if (!isDirty()) return true;
    const p = doSave();
    inflight.current = p;
    try {
      return await p;
    } finally {
      inflight.current = null;
    }
  };
  useLayoutEffect(() => {
    latest.current = { storyId: latest.current.storyId ?? storyId, meta, segs };
    flushRef.current = flush;
  });


  // Warn before leaving with unsaved work.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty() || inflight.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearTimeout(timer.current);
    };
  }, []);

  // ── Changes ────────────────────────────────────────────────────────────
  const changeMeta = (patch: Partial<Meta>) => {
    setMeta((m) => ({ ...m, ...patch }));
    metaRev.current++;
    scheduleSave();
  };

  const changeSegs = (next: Seg[] | ((prev: Seg[]) => Seg[])) => {
    setSegs(next);
    segRev.current++;
    scheduleSave();
  };

  /** Re-splits text, reusing the ids of segments whose text did not change. */
  const resplit = (text: string, t = target) => {
    const pool = new Map<string, Seg[]>();
    for (const s of latest.current.segs) {
      const k = s.body.trim();
      pool.set(k, [...(pool.get(k) ?? []), s]);
    }
    return segmentStory(text, { target: t }).map((body): Seg => {
      const old = pool.get(body)?.shift();
      return old ? { ...old, body } : { key: newKey(), body, linkUrl: null };
    });
  };

  const onCompose = (text: string) => {
    setComposeText(text);
    changeSegs(resplit(text));
  };

  const onTarget = (t: number) => {
    setTarget(t);
    if (mode === 'compose') changeSegs(resplit(composeText, t));
  };

  const switchMode = (next: 'compose' | 'segments') => {
    if (next === mode) return;
    if (next === 'compose') setComposeText(joinSegments(segs.map((s) => s.body).filter((b) => b.trim())));
    setMode(next);
  };

  const updateSeg = (key: string, patch: Partial<Seg>) =>
    changeSegs((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));

  // ── Images ─────────────────────────────────────────────────────────────
  const segFile = useRef<HTMLInputElement>(null);
  const segTarget = useRef<string | null>(null);
  const coverFile = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [coverMediaId, setCoverMediaId] = useState<string | null>(initial?.coverMediaId ?? null);
  const [imageError, setImageError] = useState<string | null>(null);

  const pickSegImage = (key: string) => {
    segTarget.current = key;
    segFile.current?.click();
  };

  const onSegImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const key = segTarget.current;
    e.target.value = '';
    if (!file || !key) return;
    const bad = imageProblem(file);
    if (bad) return setImageError(bad);
    setImageError(null);
    setUploading(key);
    try {
      const m = await browserApi.media.upload('segment', file, file.type as ImageType);
      updateSeg(key, { mediaId: m.id, imageUrl: URL.createObjectURL(file) });
    } catch (err) {
      setImageError(problemOf(err).message);
    }
    setUploading(null);
  };

  /** Covers are saved straight away (the draft is saved first if it is new). */
  const onCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const bad = imageProblem(file);
    if (bad) return setImageError(bad);
    setImageError(null);
    setUploading('cover');
    try {
      if (!(await flush()) || !latest.current.storyId) throw new Error('Add a title or some text first, so the draft can be saved.');
      const m = await browserApi.media.upload('cover', file, file.type as ImageType);
      await browserApi.stories.update(latest.current.storyId, { coverMediaId: m.id });
      setCoverMediaId(m.id);
    } catch (err) {
      setImageError(err instanceof Error && !(err instanceof ApiError) ? err.message : problemOf(err).message);
    }
    setUploading(null);
  };

  const removeCover = async () => {
    if (!latest.current.storyId) return;
    setUploading('cover');
    try {
      await browserApi.stories.update(latest.current.storyId, { coverMediaId: null });
      setCoverMediaId(null);
    } catch (err) {
      setImageError(problemOf(err).message);
    }
    setUploading(null);
  };

  const move = (i: number, dir: -1 | 1) =>
    changeSegs((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  const split = (i: number) => {
    const s = segs[i]!;
    const at = cursors.current.get(s.key) ?? Math.floor(s.body.length / 2);
    const halves = splitSegmentAt(s.body, at);
    if (!halves) return;
    const added: Seg = { key: newKey(), body: halves[1], linkUrl: null };
    changeSegs((prev) => [...prev.slice(0, i), { ...s, body: halves[0] }, added, ...prev.slice(i + 1)]);
    requestAnimationFrame(() => textareas.current.get(added.key)?.focus());
  };

  const merge = (i: number) =>
    changeSegs((prev) => {
      const a = prev[i];
      const b = prev[i + 1];
      if (!a || !b) return prev;
      return [...prev.slice(0, i), { ...a, body: mergeSegments(a.body, b.body), linkUrl: a.linkUrl ?? b.linkUrl }, ...prev.slice(i + 2)];
    });

  const remove = (i: number) => {
    if (segs[i]!.body.trim() && !confirm(`Delete segment ${i + 1}?`)) return;
    changeSegs((prev) => prev.filter((_, k) => k !== i));
  };

  const insertAfter = (i: number) => {
    const added: Seg = { key: newKey(), body: '', linkUrl: null };
    changeSegs((prev) => [...prev.slice(0, i + 1), added, ...prev.slice(i + 1)]);
    setPreviewIndex(i + 1);
    requestAnimationFrame(() => textareas.current.get(added.key)?.focus());
  };

  const addTag = () => {
    const t = tagDraft.trim().toLowerCase().replace(/\s+/g, '-').replace(/^#/, '');
    if (!t) return;
    if (t.length < 2 || t.length > 30 || !TAG_RE.test(t)) {
      setTagError('Tags are 2–30 letters, numbers or dashes');
      return;
    }
    if (meta.tags.length >= MAX_TAGS) {
      setTagError(`Up to ${MAX_TAGS} tags`);
      return;
    }
    setTagError(null);
    setTagDraft('');
    if (!meta.tags.includes(t)) changeMeta({ tags: [...meta.tags, t] });
  };

  // ── Publishing ─────────────────────────────────────────────────────────
  const act = async (kind: NonNullable<typeof busy>, run: (id: string) => Promise<void>) => {
    setBusy(kind);
    setNotice(null);
    try {
      if (!(await flush())) return;
      const id = latest.current.storyId;
      if (!id) {
        setProblem({ message: 'Write something first.' });
        return;
      }
      await run(id);
      setProblem(null);
    } catch (e) {
      setProblem(problemOf(e));
    } finally {
      setBusy(null);
    }
  };

  const publish = () =>
    act('publish', async (id) => {
      applyStory(await browserApi.stories.publish(id));
      setScheduling(false);
      setNotice('Published. It now shows on Home under New stories.');
    });

  const schedule = () =>
    act('schedule', async (id) => {
      if (!scheduleValue) throw new ApiError(422, 'validation_failed', 'Pick a date and time');
      const s = await browserApi.stories.schedule(id, new Date(scheduleValue));
      applyStory(s);
      setScheduling(false);
      setNotice(`Scheduled for ${formatDateTime(s.scheduledAt!)}.`);
    });

  const unpublish = () => {
    const what = status === 'scheduled' ? 'Cancel the schedule and move this story back to drafts?' : 'Unpublish this story? Readers will no longer see it.';
    if (!confirm(what)) return;
    void act('unpublish', async (id) => {
      applyStory(await browserApi.stories.unpublish(id));
      setNotice('Moved back to drafts.');
    });
  };

  const deleteStory = async () => {
    if (!storyId) {
      router.push('/studio');
      return;
    }
    if (!confirm('Delete this story? This cannot be undone.')) return;
    setBusy('delete');
    try {
      clearTimeout(timer.current);
      await browserApi.stories.remove(storyId);
      savedMetaRev.current = metaRev.current;
      savedSegRev.current = segRev.current;
      router.push('/studio');
      router.refresh();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(null);
    }
  };

  const openSchedule = () => {
    const base = scheduledAt ? new Date(scheduledAt) : new Date(Date.now() + 60 * 60 * 1000);
    setScheduleValue(toLocalInput(base));
    setScheduleMin(toLocalInput(new Date(Date.now() + 2 * 60 * 1000)));
    setScheduling(true);
  };

  // ── Derived ────────────────────────────────────────────────────────────
  const bodies = useMemo(() => segs.map((s) => s.body).filter((b) => b.trim()), [segs]);
  const live = status === 'published' || status === 'scheduled';
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  const fieldMessages = problem?.fields ? Object.values(problem.fields).flat() : [];

  const saveLabel =
    save === 'saving'
      ? 'Saving…'
      : save === 'dirty'
        ? 'Unsaved changes'
        : save === 'error'
          ? 'Not saved'
          : savedAt
            ? `Saved ${formatTime(savedAt)}`
            : storyId
              ? 'All changes saved'
              : 'Not saved yet';

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/studio" className="text-sm font-bold text-muted no-underline">
            ← Studio
          </Link>
          <StatusBadge status={status} />
        </div>
        <p
          role="status"
          className={`text-[13px] font-semibold ${save === 'error' ? 'text-ember-text' : 'text-muted'}`}
        >
          {saveLabel}
          {save === 'error' && (
            <button type="button" onClick={() => void flush()} className="ml-2 underline">
              Retry
            </button>
          )}
        </p>
      </div>

      {problem && (
        <div role="alert" className="rounded-xl bg-ember-soft px-4 py-3 text-sm font-semibold text-ember-deep">
          <p>{problem.message}</p>
          {fieldMessages.length > 0 && (
            <ul className="mt-1 list-disc pl-5 font-normal">
              {fieldMessages.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-xl bg-[#E3F1EA] px-4 py-3 text-sm font-semibold text-[#1F6B4F]">
          {notice}
        </p>
      )}

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* Writing column */}
        <section className="flex min-w-0 flex-1 flex-col gap-4">
          <label className="flex flex-col">
            <span className="sr-only">Title</span>
            <input
              value={meta.title}
              onChange={(e) => changeMeta({ title: e.target.value })}
              placeholder="Story title"
              maxLength={120}
              className="bg-transparent text-[30px] font-black tracking-[-0.02em] outline-none placeholder:text-[#B9B5AE]"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Editing mode" className="flex rounded-full border border-line bg-surface p-1">
              {(
                [
                  ['compose', 'One text'],
                  ['segments', `Segments (${bodies.length})`],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => switchMode(m)}
                  className={`h-8 rounded-full px-4 text-[13px] font-bold ${mode === m ? 'bg-ink text-white' : 'text-body'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-[13px] text-muted">
              <span>Segment length ≈ {target}</span>
              <input
                type="range"
                min={SEGMENT_TARGET_MIN}
                max={SEGMENT_TARGET_MAX}
                step={20}
                value={target}
                onChange={(e) => onTarget(Number(e.target.value))}
                className="accent-[#121212]"
              />
            </label>
          </div>

          {mode === 'compose' ? (
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-2">
                <span className="text-[13px] text-muted">
                  Write or paste your story. Pods splits it at paragraphs and sentences as you type; switch to Segments to
                  fine-tune.
                  {segs.some((s) => s.id) && ' Editing here re-splits the whole story.'}
                </span>
                <textarea
                  value={composeText}
                  onChange={(e) => onCompose(e.target.value)}
                  placeholder="Once upon a time…"
                  rows={18}
                  className="min-h-[360px] w-full resize-y rounded-card border border-line bg-surface p-5 text-[17px] leading-[1.6] outline-none focus:border-ink"
                />
              </label>
              <p className="text-[13px] text-muted">
                {composeText.length.toLocaleString()} characters → <b className="text-ink">{bodies.length}</b>{' '}
                {bodies.length === 1 ? 'segment' : 'segments'}
              </p>
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {segs.map((s, i) => {
                const over = s.body.length > SEGMENT_MAX_CHARS;
                return (
                  <li
                    key={s.key}
                    className={`flex flex-col gap-2 rounded-[18px] border bg-surface p-4 ${over ? 'border-ember-text' : previewIndex === i ? 'border-line-strong' : 'border-line'}`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-muted">
                      <span>Segment {i + 1}</span>
                      <span className={over ? 'font-bold text-ember-text' : ''}>
                        {s.body.length.toLocaleString()} / {SEGMENT_MAX_CHARS.toLocaleString()}
                      </span>
                    </div>
                    <label className="flex flex-col">
                      <span className="sr-only">Segment {i + 1} text</span>
                      <textarea
                        ref={(el) => {
                          if (el) textareas.current.set(s.key, el);
                          else textareas.current.delete(s.key);
                        }}
                        value={s.body}
                        onChange={(e) => {
                          cursors.current.set(s.key, e.target.selectionStart);
                          updateSeg(s.key, { body: e.target.value });
                        }}
                        onSelect={(e) => cursors.current.set(s.key, e.currentTarget.selectionStart)}
                        onFocus={() => setPreviewIndex(segs.slice(0, i).filter((x) => x.body.trim()).length)}
                        rows={Math.max(3, Math.ceil(s.body.length / 70) + s.body.split('\n').length - 1)}
                        className="w-full resize-y bg-transparent text-[16px] leading-[1.6] outline-none"
                      />
                    </label>
                    {s.mediaId && (
                      <div className="relative">
                        {s.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={s.imageUrl} alt={`Segment ${i + 1} image`} className="max-h-64 w-full rounded-xl object-cover" />
                        ) : (
                          <div className="flex h-24 items-center justify-center rounded-xl bg-chip text-[13px] text-muted">Image attached</div>
                        )}
                        <button
                          type="button"
                          onClick={() => updateSeg(s.key, { mediaId: null, imageUrl: null })}
                          className="absolute right-2 top-2 rounded-full bg-ink/80 px-3 py-1 text-[12px] font-bold text-white"
                        >
                          Remove image
                        </button>
                      </div>
                    )}
                    {(s.showLink || s.linkUrl) && (
                      <label className="flex items-center gap-2 text-[13px]">
                        <span className="font-semibold text-muted">Link</span>
                        <input
                          type="url"
                          value={s.linkUrl ?? ''}
                          onChange={(e) => updateSeg(s.key, { linkUrl: e.target.value || null })}
                          placeholder="https://"
                          className="h-9 flex-1 rounded-xl border border-line px-3 outline-none focus:border-ink"
                        />
                      </label>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      <SegButton onClick={() => move(i, -1)} disabled={i === 0} label="Move up">
                        ↑
                      </SegButton>
                      <SegButton onClick={() => move(i, 1)} disabled={i === segs.length - 1} label="Move down">
                        ↓
                      </SegButton>
                      <SegButton onClick={() => split(i)} disabled={s.body.trim().length < 2}>
                        Split at cursor
                      </SegButton>
                      <SegButton onClick={() => merge(i)} disabled={i === segs.length - 1}>
                        Merge with next
                      </SegButton>
                      {!s.showLink && !s.linkUrl && (
                        <SegButton onClick={() => updateSeg(s.key, { showLink: true })}>Add link</SegButton>
                      )}
                      {!s.mediaId && (
                        <SegButton onClick={() => pickSegImage(s.key)} disabled={uploading === s.key}>
                          {uploading === s.key ? 'Uploading…' : 'Add image'}
                        </SegButton>
                      )}
                      <SegButton onClick={() => insertAfter(i)}>Add below</SegButton>
                      <SegButton onClick={() => remove(i)} danger>
                        Delete
                      </SegButton>
                    </div>
                  </li>
                );
              })}
              <li>
                <button
                  type="button"
                  onClick={() => insertAfter(segs.length - 1)}
                  className="flex h-12 w-full items-center justify-center rounded-[18px] border-2 border-dashed border-line-strong text-sm font-bold text-body"
                >
                  + Add segment
                </button>
              </li>
            </ol>
          )}
          <input ref={segFile} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={onSegImage} />
          {imageError && (
            <p role="alert" className="text-[13px] font-semibold text-ember-text">
              {imageError}
            </p>
          )}
          <p className="text-[12px] text-muted">JPEG, PNG or WebP, up to 5 MB. Images on paid segments are only shown to readers who unlocked them.</p>
        </section>

        {/* Side panel */}
        <aside className="flex w-full flex-col gap-4 xl:sticky xl:top-6 xl:w-[300px] xl:shrink-0">
          <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <h2 className="text-[15px] font-bold">Publish</h2>
            <p className="text-[13px] text-muted">
              {status === 'published' && publishedAt
                ? `Live since ${formatDateTime(publishedAt)}. Edits go live as they save.`
                : status === 'scheduled' && scheduledAt
                  ? `Goes live ${formatDateTime(scheduledAt)}.`
                  : status === 'hidden'
                    ? 'Hidden by moderators. Contact support if you think this is a mistake.'
                    : 'Only you can see this draft.'}
            </p>

            {status !== 'hidden' && (
              <div className="flex flex-col gap-2">
                {status !== 'published' && (
                  <button
                    type="button"
                    onClick={() => void publish()}
                    disabled={busy !== null}
                    className="h-11 rounded-full bg-ember text-sm font-bold text-ink disabled:opacity-60"
                  >
                    {busy === 'publish' ? 'Publishing…' : 'Publish now'}
                  </button>
                )}
                {status !== 'published' && !scheduling && (
                  <button
                    type="button"
                    onClick={openSchedule}
                    disabled={busy !== null}
                    className="h-11 rounded-full border border-line-strong text-sm font-bold disabled:opacity-60"
                  >
                    {status === 'scheduled' ? 'Change time' : 'Schedule…'}
                  </button>
                )}
                {scheduling && (
                  <div className="flex flex-col gap-2 rounded-xl bg-ground p-3">
                    <label className="flex flex-col gap-1 text-[13px]">
                      <span className="font-semibold">Publish on</span>
                      <input
                        type="datetime-local"
                        value={scheduleValue}
                        min={scheduleMin}
                        onChange={(e) => setScheduleValue(e.target.value)}
                        className="h-10 rounded-xl border border-line bg-surface px-3 outline-none focus:border-ink"
                      />
                      <span className="text-[12px] text-muted">Your time ({timeZone})</span>
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void schedule()}
                        disabled={busy !== null}
                        className="h-10 flex-1 rounded-full bg-ink text-sm font-bold text-white disabled:opacity-60"
                      >
                        {busy === 'schedule' ? 'Scheduling…' : 'Schedule'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduling(false)}
                        className="h-10 rounded-full border border-line-strong px-4 text-sm font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {storyId && (
                  <a
                    href={`/s/${status === 'published' && slug ? slug : storyId}`}
                    target="_blank"
                    rel="noopener"
                    className="flex h-11 items-center justify-center rounded-full border border-line-strong text-sm font-bold no-underline"
                  >
                    {status === 'published' ? 'Open in reader ↗' : 'Preview in reader ↗'}
                  </a>
                )}
                {status === 'published' && slug && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(`${window.location.origin}/s/${slug}`)
                        .then(() => {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        })
                        .catch(() => window.prompt('Copy this link', `${window.location.origin}/s/${slug}`));
                    }}
                    className="h-11 rounded-full border border-line-strong text-sm font-bold"
                  >
                    {copied ? 'Link copied' : 'Copy share link'}
                  </button>
                )}
                {status === 'published' && storyId && (
                  <Link
                    href={`/studio/${storyId}/stats`}
                    className="flex h-11 items-center justify-center rounded-full border border-line-strong text-sm font-bold no-underline"
                  >
                    See stats
                  </Link>
                )}
                {live && (
                  <button
                    type="button"
                    onClick={unpublish}
                    disabled={busy !== null}
                    className="h-11 rounded-full border border-line-strong text-sm font-bold disabled:opacity-60"
                  >
                    {status === 'scheduled' ? 'Cancel schedule' : 'Unpublish'}
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <h2 className="text-[15px] font-bold">Preview</h2>
            <StoryPreview
              title={meta.title}
              coverColor={meta.coverColor}
              segments={bodies}
              index={previewIndex}
              onIndex={setPreviewIndex}
            />
          </section>

          <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
            <h2 className="text-[15px] font-bold">Details</h2>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-muted">Cover photo</span>
              {coverMediaId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={mediaSrc(coverMediaId)} alt="Cover" className="aspect-[3/4] w-32 rounded-xl object-cover" />
              ) : null}
              <div className="flex gap-3 text-[13px] font-bold">
                <button type="button" onClick={() => coverFile.current?.click()} disabled={uploading === 'cover'} className="text-ember-text">
                  {uploading === 'cover' ? 'Uploading…' : coverMediaId ? 'Change photo' : 'Add a photo'}
                </button>
                {coverMediaId && (
                  <button type="button" onClick={removeCover} disabled={uploading === 'cover'} className="text-muted">
                    Remove
                  </button>
                )}
              </div>
              <input ref={coverFile} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={onCover} />
            </div>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-[13px] font-semibold text-muted">{coverMediaId ? 'Colour (behind the photo)' : 'Cover colour'}</legend>
              <div className="flex flex-wrap gap-2">
                {coverColors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cover ${c}`}
                    aria-pressed={meta.coverColor.toLowerCase() === c.toLowerCase()}
                    onClick={() => changeMeta({ coverColor: c })}
                    className={`size-9 rounded-full ${meta.coverColor.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-ember ring-offset-2' : ''}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </fieldset>

            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-semibold text-muted">Category</span>
              <select
                value={meta.categoryId ?? ''}
                onChange={(e) => changeMeta({ categoryId: e.target.value || null })}
                className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
              >
                <option value="">No category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-col gap-1.5 text-[13px]">
              <label htmlFor="tag-input" className="font-semibold text-muted">
                Tags ({meta.tags.length}/{MAX_TAGS})
              </label>
              {meta.tags.length > 0 && (
                <ul className="flex flex-wrap gap-1.5">
                  {meta.tags.map((t) => (
                    <li key={t} className="flex h-8 items-center gap-1 rounded-full bg-chip pl-3 pr-1 text-[13px] font-semibold">
                      #{t}
                      <button
                        type="button"
                        aria-label={`Remove tag ${t}`}
                        onClick={() => changeMeta({ tags: meta.tags.filter((x) => x !== t) })}
                        className="flex size-6 items-center justify-center rounded-full hover:bg-line"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {meta.tags.length < MAX_TAGS && (
                <input
                  id="tag-input"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  onBlur={addTag}
                  placeholder="Type a tag and press Enter"
                  className="h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
                />
              )}
              {tagError && <span className="text-ember-text">{tagError}</span>}
            </div>
          </section>

          <PricingPanel storyId={storyId} initial={initial?.pricing} segmentCount={bodies.length} />

          <button
            type="button"
            onClick={() => void deleteStory()}
            disabled={busy !== null}
            className="self-start text-[13px] font-bold text-ember-text disabled:opacity-60"
          >
            {busy === 'delete' ? 'Deleting…' : storyId ? 'Delete story' : 'Discard'}
          </button>
        </aside>
      </div>
    </main>
  );
}

function SegButton({
  children,
  onClick,
  disabled,
  danger,
  label,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`h-8 min-w-8 rounded-full border px-3 text-[12px] font-bold disabled:opacity-40 ${
        danger ? 'border-ember-text text-ember-text' : 'border-line-strong text-body'
      }`}
    >
      {children}
    </button>
  );
}
