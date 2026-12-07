'use client';

import { ApiError } from '@pods/api-client';
import {
  COMMENT_MAX_CHARS,
  formatMoney,
  nairaToMinor,
  TIP_MAX_MINOR,
  TIP_MESSAGE_MAX,
  TIP_MIN_MINOR,
  TIP_PRESETS_MINOR,
  REPORT_REASON_LABELS,
  ReportReason,
  type Comment,
  type CommentReply,
  type Engagement,
  type ReportTarget,
} from '@pods/contracts';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { BookmarkIcon, CommentIcon, FlagIcon, HeartIcon, ShareIcon } from '@/components/icons';
import { browserApi } from '@/lib/browser-api';
import { compactCount, timeAgo } from '@/lib/format';

const errorText = (e: unknown, fallback: string) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : fallback;

// ── Engagement state (counts + my like/save) ────────────────────────────
export function useEngagement(storyId: string) {
  const [state, setState] = useState<Engagement | null>(null);
  useEffect(() => {
    let live = true;
    browserApi.engagement
      .get(storyId)
      .then((e) => live && setState(e))
      .catch(() => live && setState(null));
    return () => {
      live = false;
    };
  }, [storyId]);
  return [state, setState] as const;
}

export type Sheet = { kind: 'comments' } | { kind: 'tip' } | { kind: 'report'; target: ReportTarget; id: string; label: string };

/** Like, comments, save, share and report, as a row of icon buttons on the dark reader. */
export function StoryActions({
  storyId,
  title,
  sharePath,
  signedIn,
  isOwner,
  engagement,
  setEngagement,
  open,
}: {
  storyId: string;
  title: string;
  sharePath: string;
  signedIn: boolean;
  isOwner: boolean;
  engagement: Engagement | null;
  setEngagement: (e: Engagement) => void;
  open: (s: Sheet) => void;
}) {
  const pathname = usePathname();
  const [note, setNote] = useState<string | null>(null);
  const flash = (msg: string) => {
    setNote(msg);
    setTimeout(() => setNote(null), 2200);
  };
  const login = `/login?next=${encodeURIComponent(pathname)}`;

  const toggleLike = async () => {
    if (!engagement) return;
    const liked = !engagement.liked;
    const before = engagement;
    setEngagement({ ...engagement, liked, likesCount: engagement.likesCount + (liked ? 1 : -1) });
    try {
      const r = liked ? await browserApi.engagement.like(storyId) : await browserApi.engagement.unlike(storyId);
      setEngagement({ ...before, liked: r.liked, likesCount: r.likesCount });
    } catch {
      setEngagement(before);
      flash('That did not work. Try again.');
    }
  };

  const toggleSave = async () => {
    if (!engagement) return;
    const bookmarked = !engagement.bookmarked;
    const before = engagement;
    setEngagement({ ...engagement, bookmarked });
    try {
      const r = bookmarked ? await browserApi.engagement.bookmark(storyId) : await browserApi.engagement.unbookmark(storyId);
      setEngagement({ ...before, bookmarked: r.bookmarked });
      flash(r.bookmarked ? 'Saved to your Library' : 'Removed from Saved');
    } catch {
      setEngagement(before);
      flash('That did not work. Try again.');
    }
  };

  const share = async () => {
    const shareUrl = new URL(sharePath, window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: title || 'A story on Pods', url: shareUrl });
      else {
        await navigator.clipboard.writeText(shareUrl);
        flash('Link copied');
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') flash('Could not share. Copy the address bar instead.');
    }
  };

  const btn = 'flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] font-bold text-white no-underline hover:bg-white/10 hover:text-white';
  const signedOutLike = (
    <Link href={login} className={btn} aria-label="Sign in to like this story">
      <HeartIcon size={22} />
      {engagement ? compactCount(engagement.likesCount) : ''}
    </Link>
  );

  return (
    <div className="relative flex items-center gap-0.5">
      {signedIn ? (
        <button
          type="button"
          onClick={() => void toggleLike()}
          disabled={!engagement}
          aria-pressed={!!engagement?.liked}
          aria-label={engagement?.liked ? 'Unlike' : 'Like'}
          className={btn}
        >
          <span className={engagement?.liked ? 'text-ember' : ''}>
            <HeartIcon size={22} filled={!!engagement?.liked} />
          </span>
          {engagement ? compactCount(engagement.likesCount) : ''}
        </button>
      ) : (
        signedOutLike
      )}
      <button type="button" onClick={() => open({ kind: 'comments' })} aria-label="Comments" className={btn}>
        <CommentIcon size={22} />
        {engagement ? compactCount(engagement.commentsCount) : ''}
      </button>
      {signedIn ? (
        <button
          type="button"
          onClick={() => void toggleSave()}
          disabled={!engagement}
          aria-pressed={!!engagement?.bookmarked}
          aria-label={engagement?.bookmarked ? 'Remove from Saved' : 'Save'}
          className={btn}
        >
          <BookmarkIcon size={22} filled={!!engagement?.bookmarked} />
        </button>
      ) : (
        <Link href={login} className={btn} aria-label="Sign in to save this story">
          <BookmarkIcon size={22} />
        </Link>
      )}
      <button type="button" onClick={() => void share()} aria-label="Share" className={btn}>
        <ShareIcon size={22} />
      </button>
      {signedIn && !isOwner && (
        <button
          type="button"
          onClick={() => open({ kind: 'report', target: 'story', id: storyId, label: 'this story' })}
          aria-label="Report this story"
          className={btn}
        >
          <FlagIcon size={20} />
        </button>
      )}
      {note && (
        <p role="status" className="absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-night">
          {note}
        </p>
      )}
    </div>
  );
}

// ── Sheet frame ─────────────────────────────────────────────────────────
function SheetFrame({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/50" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85%] min-h-[50%] flex-col rounded-t-[24px] bg-surface text-ink outline-none"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-[16px] font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-11 items-center justify-center rounded-full text-2xl hover:bg-chip">
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── Comments ────────────────────────────────────────────────────────────
export function CommentsSheet({
  storyId,
  signedIn,
  onClose,
  onCountChange,
}: {
  storyId: string;
  signedIn: boolean;
  onClose: () => void;
  onCountChange: (delta: number) => void;
}) {
  const pathname = usePathname();
  const [items, setItems] = useState<Comment[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ id: string; label: string } | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const load = async (cursor?: string) => {
    setFailed(false);
    try {
      const page = await browserApi.comments.list(storyId, cursor);
      setItems((cur) => (cursor && cur ? [...cur, ...page.items] : page.items));
      setNext(page.nextCursor);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    let live = true;
    browserApi.comments
      .list(storyId)
      .then((page) => {
        if (!live) return;
        setItems(page.items);
        setNext(page.nextCursor);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [storyId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (replyTo) {
        const reply = await browserApi.comments.reply(replyTo.id, body);
        // The API threads replies under the top-level comment.
        setItems((cur) =>
          (cur ?? []).map((c) =>
            c.id === replyTo.id || c.replies.some((r) => r.id === replyTo.id) ? { ...c, replies: [...c.replies, reply] } : c,
          ),
        );
      } else {
        const created = await browserApi.comments.create(storyId, body);
        setItems((cur) => [created, ...(cur ?? [])]);
      }
      onCountChange(1);
      setBody('');
      setReplyTo(null);
    } catch (err) {
      setError(errorText(err, 'Your comment was not sent. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Remove this comment?')) return;
    try {
      await browserApi.comments.remove(id);
      const gone = (c: CommentReply): CommentReply => (c.id === id ? { ...c, removed: true, body: null, author: null, canDelete: false } : c);
      setItems((cur) =>
        (cur ?? [])
          .map((c) => ({ ...gone(c), replies: c.replies.map(gone) }))
          .filter((c) => !c.removed || c.replies.some((r) => !r.removed)),
      );
      onCountChange(-1);
    } catch (err) {
      setError(errorText(err, 'Could not remove that comment.'));
    }
  };

  if (reporting) {
    return <ReportSheet target="comment" id={reporting.id} label={reporting.label} onClose={() => setReporting(null)} />;
  }

  const row = (c: CommentReply, isReply: boolean, threadId: string) => (
    <div className={`flex gap-3 ${isReply ? 'ml-11' : ''}`}>
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-full bg-chip font-bold text-body ${isReply ? 'size-7 text-[12px]' : 'size-8 text-[13px]'}`}
      >
        {c.author?.displayName.slice(0, 1).toUpperCase() ?? '·'}
      </span>
      <div className="min-w-0 flex-1">
        {c.removed ? (
          <p className="text-[14px] italic text-muted">Comment removed</p>
        ) : (
          <>
            <p className="text-[13px]">
              <Link href={`/u/${c.author!.username}`} className="font-bold text-ink no-underline hover:underline">
                {c.author!.displayName}
              </Link>
              {c.isWriter && <span className="ml-1.5 rounded-full bg-ember-soft px-1.5 py-0.5 text-[11px] font-bold text-ember-text">Writer</span>}
              <span className="ml-1.5 text-muted">{timeAgo(c.createdAt)}</span>
            </p>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-[14px] leading-snug text-body">{c.body}</p>
            <div className="mt-1 flex gap-3 text-[12px] font-bold text-muted">
              {signedIn && (
                <button
                  type="button"
                  className="py-1 hover:text-ink"
                  onClick={() => {
                    setReplyTo({ id: threadId, name: c.author!.displayName });
                    input.current?.focus();
                  }}
                >
                  Reply
                </button>
              )}
              {c.canDelete && (
                <button type="button" className="py-1 hover:text-ink" onClick={() => void remove(c.id)}>
                  Remove
                </button>
              )}
              {signedIn && !c.canDelete && (
                <button type="button" className="py-1 hover:text-ink" onClick={() => setReporting({ id: c.id, label: 'this comment' })}>
                  Report
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <SheetFrame title="Comments" onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {items === null ? (
          failed ? (
            <p className="text-[14px] text-muted">
              Comments did not load.{' '}
              <button type="button" className="font-bold text-ink underline" onClick={() => void load()}>
                Try again
              </button>
            </p>
          ) : (
            <p role="status" className="text-[14px] text-muted">
              Loading…
            </p>
          )
        ) : items.length ? (
          <ul className="flex flex-col gap-5">
            {items.map((c) => (
              <li key={c.id} className="flex flex-col gap-3">
                {row(c, false, c.id)}
                {c.replies.map((r) => (
                  <div key={r.id}>{row(r, true, c.id)}</div>
                ))}
              </li>
            ))}
            {next && (
              <li>
                <button type="button" onClick={() => void load(next)} className="text-[13px] font-bold text-ink underline">
                  Older comments
                </button>
              </li>
            )}
          </ul>
        ) : (
          <p className="py-6 text-center text-[14px] text-muted">No comments yet. Say what you thought.</p>
        )}
      </div>

      {signedIn ? (
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-1.5 border-t border-line px-4 py-3">
          {replyTo && (
            <p className="flex items-center justify-between text-[12px] text-muted">
              Replying to {replyTo.name}
              <button type="button" className="font-bold text-ink" onClick={() => setReplyTo(null)}>
                Cancel
              </button>
            </p>
          )}
          {error && (
            <p role="alert" className="text-[12px] font-bold text-ember-text">
              {error}
            </p>
          )}
          <div className="flex items-end gap-2">
            <label className="sr-only" htmlFor="comment-body">
              {replyTo ? 'Your reply' : 'Your comment'}
            </label>
            <textarea
              id="comment-body"
              ref={input}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={COMMENT_MAX_CHARS}
              rows={1}
              placeholder={replyTo ? 'Write a reply' : 'Add a comment'}
              className="max-h-28 min-h-11 flex-1 resize-none rounded-[22px] border border-line bg-ground px-4 py-2.5 text-[14px] outline-none focus:border-line-strong"
            />
            <button
              type="submit"
              disabled={busy || !body.trim()}
              className="h-11 rounded-full bg-ink px-4 text-[14px] font-bold text-on-ink disabled:opacity-40"
            >
              {busy ? 'Sending' : 'Send'}
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-line px-5 py-4 text-[14px]">
          <Link href={`/login?next=${encodeURIComponent(pathname)}`} className="font-bold text-ink">
            Sign in
          </Link>{' '}
          to join the conversation.
        </p>
      )}
    </SheetFrame>
  );
}

// ── Reports ─────────────────────────────────────────────────────────────
export function ReportSheet({ target, id, label, onClose }: { target: ReportTarget; id: string; label: string; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    setState('busy');
    setError(null);
    try {
      await browserApi.report({ targetType: target, targetId: id, reason, details: details.trim() || undefined });
      setState('done');
    } catch (err) {
      setError(errorText(err, 'Your report was not sent. Try again.'));
      setState('idle');
    }
  };

  return (
    <SheetFrame title={`Report ${label}`} onClose={onClose}>
      {state === 'done' ? (
        <div className="flex flex-col gap-3 px-5 py-6">
          <p className="text-[16px] font-bold">Thanks for telling us</p>
          <p className="text-[14px] text-body">Our moderators will look at it. You will not be named to the writer.</p>
          <button type="button" onClick={onClose} className="h-11 self-start rounded-full bg-ink px-5 text-[14px] font-bold text-on-ink">
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-2 text-[14px] text-body">What is wrong with {label}?</legend>
            {ReportReason.options.map((r) => (
              <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-tile px-2 hover:bg-ground">
                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4 accent-ember" />
                <span className="text-[15px]">{REPORT_REASON_LABELS[r]}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-1.5 text-[13px] font-bold">
            Anything else? (optional)
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
              rows={3}
              className="rounded-tile border border-line bg-ground px-3 py-2 text-[14px] font-normal outline-none focus:border-line-strong"
            />
          </label>
          {error && (
            <p role="alert" className="text-[13px] font-bold text-ember-text">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!reason || state === 'busy'}
            className="h-11 self-start rounded-full bg-ink px-5 text-[14px] font-bold text-on-ink disabled:opacity-40"
          >
            {state === 'busy' ? 'Sending' : 'Send report'}
          </button>
        </form>
      )}
    </SheetFrame>
  );
}

// ── Paid stories ────────────────────────────────────────────────────────
/** Starts checkout and sends the browser to the provider. Returns an error message on failure. */
async function goToCheckout(body: Parameters<typeof browserApi.checkout>[0]): Promise<string | null> {
  try {
    const { authorizationUrl } = await browserApi.checkout(body);
    window.location.assign(authorizationUrl);
    return null;
  } catch (e) {
    return errorText(e, 'Payment could not start. Try again.');
  }
}

/** Shown in place of a locked segment. The text of locked segments never reaches the browser. */
export function Paywall({
  storyId,
  priceMinor,
  currency,
  lockedCount,
  writer,
  signedIn,
}: {
  storyId: string;
  priceMinor: string;
  currency: string;
  lockedCount: number;
  writer: string;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = formatMoney(priceMinor, currency);

  const unlock = async () => {
    setBusy(true);
    setError(await goToCheckout({ kind: 'purchase', storyId }));
    setBusy(false);
  };

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-white/10 text-2xl">
        🔒
      </span>
      <div>
        <p className="text-[22px] font-black leading-tight">Keep reading</p>
        <p className="mt-1 text-[14px] text-white/70">
          {lockedCount} more {lockedCount === 1 ? 'segment' : 'segments'} from {writer}. Pay once, read any time.
        </p>
      </div>
      {signedIn ? (
        <button
          type="button"
          onClick={() => void unlock()}
          disabled={busy}
          className="h-12 rounded-full bg-ember px-6 text-[15px] font-bold text-night disabled:opacity-60"
        >
          {busy ? 'Opening checkout…' : `Unlock for ${price}`}
        </button>
      ) : (
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}`}
          className="flex h-12 items-center rounded-full bg-ember px-6 text-[15px] font-bold text-night no-underline hover:text-night"
        >
          Sign in to unlock for {price}
        </Link>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-bold text-ember">
          {error}
        </p>
      )}
    </div>
  );
}

export function TipSheet({ creatorId, creatorName, storyId, onClose }: { creatorId: string; creatorName: string; storyId?: string; onClose: () => void }) {
  const [amount, setAmount] = useState<string>(TIP_PRESETS_MINOR[1]);
  const [custom, setCustom] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = custom ? nairaToMinor(custom) : amount;
  const valid = !!chosen && BigInt(chosen) >= TIP_MIN_MINOR && BigInt(chosen) <= TIP_MAX_MINOR;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || !chosen) return;
    setBusy(true);
    setError(await goToCheckout({ kind: 'tip', creatorId, storyId, amountMinor: chosen, message: message.trim() || undefined }));
    setBusy(false);
  };

  return (
    <SheetFrame title={`Tip ${creatorName}`} onClose={onClose}>
      <form onSubmit={(e) => void send(e)} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        <fieldset>
          <legend className="mb-2 text-[14px] text-body">Choose an amount</legend>
          <div className="flex flex-wrap gap-2">
            {TIP_PRESETS_MINOR.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={!custom && amount === m}
                onClick={() => {
                  setAmount(m);
                  setCustom('');
                }}
                className={`h-11 rounded-full border px-5 text-[15px] font-bold ${
                  !custom && amount === m ? 'border-ink bg-ink text-on-ink' : 'border-line bg-surface text-ink'
                }`}
              >
                {formatMoney(m)}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Or another amount (₦)
          <input
            inputMode="decimal"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={`${formatMoney(TIP_MIN_MINOR.toString())} to ${formatMoney(TIP_MAX_MINOR.toString())}`}
            className="h-11 rounded-tile border border-line bg-ground px-3 text-[15px] font-normal outline-none focus:border-line-strong"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Message (optional)
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={TIP_MESSAGE_MAX}
            placeholder="Say thanks"
            className="h-11 rounded-tile border border-line bg-ground px-3 text-[15px] font-normal outline-none focus:border-line-strong"
          />
        </label>
        {custom && !valid && (
          <p className="text-[13px] text-ember-text">
            Tips can be {formatMoney(TIP_MIN_MINOR.toString())} to {formatMoney(TIP_MAX_MINOR.toString())}.
          </p>
        )}
        {error && (
          <p role="alert" className="text-[13px] font-bold text-ember-text">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!valid || busy}
          className="h-12 self-start rounded-full bg-ink px-6 text-[15px] font-bold text-on-ink disabled:opacity-40"
        >
          {busy ? 'Opening checkout…' : valid && chosen ? `Send ${formatMoney(chosen)}` : 'Send tip'}
        </button>
        <p className="text-[12px] text-muted">You pay on a secure checkout page. {creatorName} sees your name and message.</p>
      </form>
    </SheetFrame>
  );
}
