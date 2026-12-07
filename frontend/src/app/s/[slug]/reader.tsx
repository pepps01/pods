'use client';

import type { ReaderSegment, ReaderSegmentPage, ReaderStory, StoryCard } from '@pods/contracts';
import { PREFETCH_AHEAD, readDurationMs } from '@pods/segmenter';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FollowButton } from '@/components/follow-button';
import { storyHref } from '@/components/story-card';
import { track } from '@/lib/analytics';
import { browserApi } from '@/lib/browser-api';
import { CommentsSheet, Paywall, ReportSheet, StoryActions, TipSheet, useEngagement, type Sheet } from '@/components/story-social';

const PAGE = 20;
const HOLD_MS = 250;
const SWIPE_PX = 50;
const SAVE_DEBOUNCE_MS = 2000;
/** Above this many segments the per-segment bars get too thin, so one bar shows overall progress. */
const MAX_BARS = 60;

// ── Small external stores (read without setState-in-effect) ─────────────
const REDUCED = '(prefers-reduced-motion: reduce)';
function useReducedMotion() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(REDUCED);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

const AUTO_KEY = 'pods.reader.autoAdvance';
const autoListeners = new Set<() => void>();
function readAutoPref(): boolean | null {
  try {
    const v = window.localStorage.getItem(AUTO_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
}
function writeAutoPref(on: boolean) {
  try {
    window.localStorage.setItem(AUTO_KEY, on ? 'on' : 'off');
  } catch {
    /* private mode: the toggle still works for this visit */
  }
  autoListeners.forEach((l) => l());
}
function useAutoAdvancePref() {
  return useSyncExternalStore(
    (cb) => {
      autoListeners.add(cb);
      window.addEventListener('storage', cb);
      return () => {
        autoListeners.delete(cb);
        window.removeEventListener('storage', cb);
      };
    },
    readAutoPref,
    () => null,
  );
}

function usePageHidden() {
  return useSyncExternalStore(
    (cb) => {
      document.addEventListener('visibilitychange', cb);
      return () => document.removeEventListener('visibilitychange', cb);
    },
    () => document.visibilityState === 'hidden',
    () => false,
  );
}

// ── Reader ──────────────────────────────────────────────────────────────
type Props = {
  story: ReaderStory;
  initial: ReaderSegmentPage;
  initialFrom: number;
  startAt: number;
  signedIn: boolean;
  /** Whether the reader already follows the writer. */
  following: boolean;
};

/**
 * Full-screen segmented reader (PRD §5): one segment per screen, progress bars, tap or
 * swipe to move, press and hold to pause, auto-advance timed by segment length, the next
 * segments fetched ahead, and the reader's place saved as they go.
 */
export function Reader({ story, initial, initialFrom, startAt, signedIn, following }: Props) {
  const router = useRouter();
  const total = initial.total;
  const [segs, setSegs] = useState<Record<number, ReaderSegment>>(() =>
    Object.fromEntries(initial.items.map((s, k) => [initialFrom + k, s])),
  );
  /** `total` means the end screen. */
  const [index, setIndex] = useState(Math.min(startAt, Math.max(total - 1, 0)));
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [related, setRelated] = useState<StoryCard[] | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [engagement, setEngagement] = useEngagement(story.id);
  const actions = (
    <StoryActions
      storyId={story.id}
      title={story.title}
      sharePath={storyHref(story)}
      signedIn={signedIn}
      isOwner={story.isOwner}
      engagement={engagement}
      setEngagement={setEngagement}
      open={setSheet}
    />
  );

  const reducedMotion = useReducedMotion();
  const autoPref = useAutoAdvancePref();
  // Reduced motion: no moving bar and no automatic page turns unless the reader asks for them.
  const auto = autoPref ?? !reducedMotion;
  const hidden = usePageHidden();

  const atEnd = index >= total;
  const seg = atEnd ? undefined : segs[index];
  const running = auto && !paused && !held && !hidden && !sheet && !!seg && !seg.locked;
  const duration = seg && !seg.locked ? readDurationMs(seg.body.length) : 0;

  const go = (to: number) => setIndex(Math.max(0, Math.min(total, to)));
  const next = () => go(index + 1);
  const prev = () => go(atEnd ? total - 1 : index - 1);
  const close = () => {
    if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) router.back();
    else router.push('/');
  };

  // ── Prefetch: keep the previous segment and the next PREFETCH_AHEAD loaded ──
  const inflight = useRef(new Set<number>());
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const want: number[] = [];
    for (let k = index - 1; k <= index + PREFETCH_AHEAD; k++) if (k >= 0 && k < total && !segs[k]) want.push(k);
    if (!want.length) return;
    const first = want[0]!;
    // Going backwards into an unloaded part fetches the page that ends there.
    const from = first < index ? Math.max(0, first - PAGE + 1) : first;
    if (inflight.current.has(from)) return;
    inflight.current.add(from);
    browserApi.reader
      .segments(story.id, { from, limit: PAGE })
      .then((page) => {
        setLoadError(false);
        setSegs((cur) => {
          const out = { ...cur };
          page.items.forEach((s, k) => (out[from + k] = s));
          return out;
        });
      })
      .catch(() => setLoadError(true))
      .finally(() => inflight.current.delete(from));
  }, [index, segs, total, story.id, retry]);

  // ── Related stories for the end screen, fetched shortly before the end ──
  const wantRelated = index >= total - 2 && related === null;
  useEffect(() => {
    if (!wantRelated) return;
    let live = true;
    browserApi.reader
      .related(story.id, 6)
      .then((r) => live && setRelated(r.items))
      .catch(() => live && setRelated([]));
    return () => {
      live = false;
    };
  }, [wantRelated, story.id]);

  // ── Auto-advance timer, drawn straight onto the current bar (no re-render per frame) ──
  const fillRef = useRef<HTMLSpanElement>(null);
  const elapsed = useRef({ index: -1, ms: 0 });
  const nextRef = useRef(next);
  useLayoutEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    if (elapsed.current.index !== index) elapsed.current = { index, ms: 0 };
    const paint = (ms: number) => {
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${reducedMotion ? 0 : Math.min(1, ms / duration)})`;
    };
    paint(elapsed.current.ms);
    if (!running) return;
    const start = performance.now() - elapsed.current.ms;
    let frame = 0;
    const tick = (now: number) => {
      const ms = now - start;
      elapsed.current.ms = ms;
      if (ms >= duration) {
        elapsed.current = { index: -1, ms: 0 };
        nextRef.current();
        return;
      }
      paint(ms);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, running, duration, reducedMotion]);

  // ── Reading progress: debounced, and flushed when the page is hidden or closed ──
  const pending = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useRef((keepalive: boolean) => {
    clearTimeout(saveTimer.current);
    const segmentId = pending.current;
    if (!segmentId) return;
    pending.current = null;
    void browserApi.reader.saveProgress({ storyId: story.id, segmentId }, { keepalive }).catch(() => {
      // Offline or signed out meanwhile; the next segment change tries again.
      pending.current ??= segmentId;
    });
  });
  const segId = seg?.id;
  useEffect(() => {
    if (!signedIn || !segId) return;
    pending.current = segId;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flush.current(false), SAVE_DEBOUNCE_MS);
  }, [segId, signedIn]);
  useEffect(() => {
    if (!signedIn) return;
    const onHide = () => document.visibilityState === 'hidden' && flush.current(true);
    const onLeave = () => flush.current(true);
    const f = flush.current;
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
      f(true);
    };
  }, [signedIn]);

  // ── Reader events for the writer's stats (each once per screen per visit) ──
  const tracked = useRef(new Set<string>());
  const once = (key: string, fire: () => void) => {
    if (tracked.current.has(key)) return;
    tracked.current.add(key);
    fire();
  };
  useEffect(() => {
    if (story.isOwner) return;
    once('open', () => track({ event: 'story_open', storyId: story.id }));
  });
  const segLocked = seg?.locked;
  useEffect(() => {
    if (story.isOwner) return;
    if (atEnd && total > 0) once('complete', () => track({ event: 'story_complete', storyId: story.id }));
    else if (segLocked === true) once('paywall', () => track({ event: 'paywall_view', storyId: story.id }));
    else if (segLocked === false) once(`seg:${index}`, () => track({ event: 'segment_view', storyId: story.id, segmentPosition: index }));
  }, [index, atEnd, segLocked, story.id, story.isOwner, total]);

  // ── Keyboard: arrows move, space pauses, Escape closes ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || sheet) return;
      const onControl = (e.target as HTMLElement | null)?.closest('button, a, input, textarea');
      if (e.key === 'ArrowRight' || e.key === 'PageDown') next();
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') prev();
      else if (e.key === ' ' && !onControl) setPaused((p) => !p);
      else if (e.key === 'Escape') close();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── Pointer: tap left/right, swipe, press and hold ──
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const holding = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('a, button')) return;
    holding.current = false;
    press.current = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        holding.current = true;
        setHeld(true);
      }, HOLD_MS),
    };
  };
  const endPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    if (holding.current) setHeld(false);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    const wasHold = holding.current;
    endPress();
    if (!p || wasHold) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) return dx < 0 ? next() : prev();
    if (Math.abs(dy) > SWIPE_PX) return; // a scroll inside a long segment, not a tap
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width / 3) prev();
    else next();
  };

  const showPaused = !atEnd && (paused || held);
  const manyBars = total > MAX_BARS;

  return (
    <div className="fixed inset-0 flex items-stretch justify-center bg-night text-white md:items-center">
      {/* Desktop arrows outside the card */}
      <button
        type="button"
        onClick={prev}
        disabled={index === 0}
        aria-label="Previous segment"
        className="mr-6 hidden size-12 items-center justify-center rounded-full bg-white/10 text-2xl hover:bg-white/20 disabled:opacity-30 md:flex"
      >
        ‹
      </button>

      <section
        aria-roledescription="story reader"
        aria-label={story.title || 'Untitled story'}
        className="relative flex h-full w-full flex-col overflow-hidden md:h-[min(860px,calc(100dvh-48px))] md:max-w-[480px] md:rounded-[28px] md:shadow-[0_10px_50px_rgba(0,0,0,0.6)]"
        style={{ background: `linear-gradient(180deg, ${story.coverColor}55 0%, #0E0D0C 38%)` }}
      >
        {/* Progress bars */}
        <div className="flex gap-[3px] px-3 pt-3" aria-hidden="true">
          {manyBars ? (
            <span className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
              <span className="block h-full bg-ember" style={{ width: `${(Math.min(index + 1, total) / total) * 100}%` }} />
            </span>
          ) : (
            Array.from({ length: Math.max(total, 1) }, (_, k) => (
              <span key={k} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
                <span
                  ref={k === index ? fillRef : undefined}
                  className="block h-full origin-left bg-ember"
                  style={{ transform: `scaleX(${k < index ? 1 : 0})` }}
                />
              </span>
            ))
          )}
        </div>

        {/* Header: writer, controls */}
        <header className="flex items-center gap-2 px-3 pt-3">
          <span aria-hidden="true" className="size-9 shrink-0 rounded-full ring-2 ring-ember" style={{ background: story.coverColor }} />
          <div className="min-w-0 flex-1 leading-tight">
            <Link
              href={`/u/${story.creator.username}`}
              className="block truncate text-[14px] font-bold text-white no-underline hover:text-white hover:underline"
            >
              {story.creator.displayName}
            </Link>
            <p className="truncate text-[12px] text-white/70">{story.title || 'Untitled'}</p>
          </div>
          {!story.isOwner && (
            <div className="shrink-0 [&>*]:h-9 [&>*]:px-3.5 [&>*]:text-[12px]">
              <FollowButton creatorId={story.creator.id} initial={following} signedIn={signedIn} tone="dark" />
            </div>
          )}
          {story.isOwner && (
            <Link
              href={`/studio/${story.id}`}
              className="flex h-11 items-center rounded-full px-3 text-[13px] font-bold text-white no-underline hover:bg-white/10 hover:text-white"
            >
              Edit
            </Link>
          )}
          <button
            type="button"
            onClick={() => writeAutoPref(!auto)}
            aria-pressed={auto}
            title="Move to the next segment automatically"
            className="flex h-11 items-center rounded-full px-3 text-[12px] font-bold hover:bg-white/10"
          >
            Auto {auto ? 'on' : 'off'}
          </button>
          {!atEnd && (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Resume' : 'Pause'}
              className="flex size-11 items-center justify-center rounded-full hover:bg-white/10"
            >
              {paused ? <PlayIcon /> : <PauseIcon />}
            </button>
          )}
          <button
            type="button"
            onClick={close}
            aria-label="Close reader"
            className="flex size-11 items-center justify-center rounded-full text-2xl hover:bg-white/10"
          >
            ×
          </button>
        </header>

        {story.status !== 'published' && (
          <p className="mx-3 mt-2 rounded-full bg-white/10 px-3 py-1.5 text-center text-[12px] font-bold">
            {story.status === 'hidden' ? 'Hidden by moderators' : 'Not published'}: only you can see this
          </p>
        )}

        {atEnd ? (
          <>
            <EndScreen story={story} related={related} signedIn={signedIn} onAgain={() => go(0)} onTip={() => setSheet({ kind: 'tip' })} />
            <footer className="flex min-h-[56px] items-center justify-end border-t border-white/10 pb-3 pr-2 pt-1">{actions}</footer>
          </>
        ) : (
          <div
            className="relative flex min-h-0 flex-1 cursor-pointer touch-pan-y select-none flex-col"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={endPress}
            onPointerLeave={endPress}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-6 py-6">
              {seg?.locked ? (
                <Paywall
                  storyId={story.id}
                  priceMinor={story.priceMinor ?? '0'}
                  currency={story.currency}
                  lockedCount={total - story.freeSegments}
                  writer={story.creator.displayName}
                  signedIn={signedIn}
                />
              ) : seg ? (
                <div key={seg.id} className={`flex flex-col gap-4 ${reducedMotion ? '' : 'animate-[podsIn_180ms_ease-out]'}`}>
                  {seg.imageUrl && (
                    // Signed, short-lived link to private storage; next/image would cache it past expiry.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={seg.imageUrl} alt="" className="max-h-[45dvh] w-full rounded-tile object-contain" draggable={false} />
                  )}
                  <p aria-live="polite" className="whitespace-pre-wrap text-[24px] leading-[36px]">
                    {seg.body}
                  </p>
                </div>
              ) : loadError ? (
                <div className="flex flex-col items-center gap-3 text-center">
                  <p className="text-[16px]">This part of the story did not load.</p>
                  <button
                    type="button"
                    onClick={() => setRetry((r) => r + 1)}
                    className="h-11 rounded-full bg-white px-5 text-[14px] font-bold text-night"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                <p className="text-center text-white/60" role="status">
                  Loading…
                </p>
              )}
            </div>

            {seg && !seg.locked && seg.linkUrl && (
              <div className="flex justify-center px-4 pb-2">
                <a
                  href={seg.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow ugc"
                  className="flex h-11 items-center rounded-full bg-white px-4 text-[13px] font-bold text-night no-underline hover:text-night"
                >
                  Open link ↗
                </a>
              </div>
            )}
            <footer className="flex min-h-[56px] items-center justify-between gap-2 pb-3 pl-4 pr-2">
              <p className="shrink-0 text-[12px] text-white/60">
                {index + 1} of {total}
                {showPaused ? ' · Paused' : ''}
              </p>
              {actions}
            </footer>
          </div>
        )}

        {sheet?.kind === 'comments' && (
          <CommentsSheet
            storyId={story.id}
            signedIn={signedIn}
            onClose={() => setSheet(null)}
            onCountChange={(d) => engagement && setEngagement({ ...engagement, commentsCount: Math.max(0, engagement.commentsCount + d) })}
          />
        )}
        {sheet?.kind === 'tip' && (
          <TipSheet creatorId={story.creator.id} creatorName={story.creator.displayName} storyId={story.id} onClose={() => setSheet(null)} />
        )}
        {sheet?.kind === 'report' && <ReportSheet target={sheet.target} id={sheet.id} label={sheet.label} onClose={() => setSheet(null)} />}

        {/* Phone keyboard and screen-reader access; desktop shows the arrows outside. */}
        <div className="sr-only md:hidden">
          <button type="button" onClick={prev} disabled={index === 0}>
            Previous segment
          </button>
          <button type="button" onClick={next} disabled={atEnd}>
            Next segment
          </button>
        </div>
      </section>

      <button
        type="button"
        onClick={next}
        disabled={atEnd}
        aria-label="Next segment"
        className="ml-6 hidden size-12 items-center justify-center rounded-full bg-white/10 text-2xl hover:bg-white/20 disabled:opacity-30 md:flex"
      >
        ›
      </button>
    </div>
  );
}

function EndScreen({
  story,
  related,
  signedIn,
  onAgain,
  onTip,
}: {
  story: ReaderStory;
  related: StoryCard[] | null;
  signedIn: boolean;
  onAgain: () => void;
  onTip: () => void;
}) {
  const here = storyHref(story);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-6">
      <div>
        <p className="text-[13px] font-bold uppercase tracking-[0.1em] text-ember">The end</p>
        <h1 className="mt-1 text-[26px] font-black leading-tight">{story.title || 'Untitled'}</h1>
        <p className="mt-1 text-[14px] text-white/70">by {story.creator.displayName}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onAgain} className="h-11 rounded-full bg-white px-5 text-[14px] font-bold text-night">
          Read again
        </button>
        <Link
          href="/"
          className="flex h-11 items-center rounded-full border border-white/30 px-5 text-[14px] font-bold text-white no-underline hover:text-white"
        >
          More stories
        </Link>
        {signedIn && !story.isOwner && (
          <button type="button" onClick={onTip} className="h-11 rounded-full bg-ember px-5 text-[14px] font-bold text-night">
            Tip {story.creator.displayName.split(' ')[0]}
          </button>
        )}
      </div>

      {!signedIn && (
        <div className="rounded-tile bg-ember-soft p-4 text-ink">
          <p className="text-[15px] font-bold">Keep your place in every story</p>
          <p className="mt-1 text-[13px] text-body">A free account saves where you stopped, on any device.</p>
          <div className="mt-3 flex gap-2">
            <Link
              href={`/signup?next=${encodeURIComponent(here)}`}
              className="flex h-11 items-center rounded-full bg-ink px-4 text-[14px] font-bold text-on-ink no-underline hover:text-on-ink"
            >
              Create account
            </Link>
            <Link href={`/login?next=${encodeURIComponent(here)}`} className="flex h-11 items-center px-3 text-[14px] font-bold text-ink">
              Sign in
            </Link>
          </div>
        </div>
      )}

      <section aria-labelledby="related-h" className="flex flex-col gap-3">
        <h2 id="related-h" className="text-[15px] font-bold">
          Read next
        </h2>
        {related === null ? (
          <p className="text-[13px] text-white/60">Loading…</p>
        ) : related.length ? (
          <ul className="flex flex-col gap-2">
            {related.map((s) => (
              <li key={s.id}>
                <Link
                  href={storyHref(s)}
                  className="flex items-center gap-3 rounded-tile bg-white/5 p-2 text-white no-underline hover:bg-white/10 hover:text-white"
                >
                  <span aria-hidden="true" className="h-14 w-11 shrink-0 rounded-lg" style={{ background: s.coverColor }} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-bold">{s.title || 'Untitled'}</span>
                    <span className="block truncate text-[12px] text-white/60">
                      {s.creator.displayName} · {s.segmentCount} screens
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-white/60">No other stories yet.</p>
        )}
      </section>
    </div>
  );
}

const PauseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </svg>
);
const PlayIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
  </svg>
);
