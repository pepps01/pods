'use client';

import { ApiError } from '@pods/api-client';
import {
  formatMoney,
  nairaToMinor,
  STORY_PRICE_MAX_MINOR,
  STORY_PRICE_MIN_MINOR,
  StoryPricingInput,
  type StoryAccess,
  type StoryPricing,
} from '@pods/contracts';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

const OPTIONS: { key: StoryAccess; label: string; hint: string }[] = [
  { key: 'free', label: 'Free', hint: 'Anyone can read every segment.' },
  { key: 'preview', label: 'Free preview, then paid', hint: 'Readers see the first segments, then unlock the rest.' },
  { key: 'paid', label: 'Paid', hint: 'Readers unlock the whole story.' },
];

const toNaira = (minor: string | null) => (minor ? (Number(BigInt(minor)) / 100).toString() : '');

/**
 * Story pricing. Saved with its own button rather than auto-saved, so a half-typed price
 * never reaches readers. Creators keep 80% after the payment provider's fee.
 */
export function PricingPanel({
  storyId,
  initial,
  segmentCount,
}: {
  storyId: string | null;
  initial: StoryPricing | undefined;
  segmentCount: number;
}) {
  const [saved, setSaved] = useState<StoryPricing | undefined>(initial);
  const [access, setAccess] = useState<StoryAccess>(initial?.access ?? 'free');
  const [price, setPrice] = useState(toNaira(initial?.priceMinor ?? null) || '200');
  const [free, setFree] = useState(String(initial?.access === 'preview' ? initial.freeSegments : Math.min(3, Math.max(1, segmentCount - 1))));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const priceMinor = nairaToMinor(price);
  const candidate =
    access === 'free'
      ? { access }
      : access === 'paid'
        ? { access, priceMinor: priceMinor ?? '' }
        : { access, priceMinor: priceMinor ?? '', freeSegments: Number(free) };
  const parsed = StoryPricingInput.safeParse(candidate);
  const tooMuchFree = access === 'preview' && segmentCount > 0 && Number(free) >= segmentCount;
  const changed =
    !saved ||
    saved.access !== access ||
    (access !== 'free' && saved.priceMinor !== priceMinor) ||
    (access === 'preview' && saved.freeSegments !== Number(free));

  const submit = async () => {
    if (!storyId || !parsed.success) return;
    setBusy(true);
    setMessage(null);
    try {
      const story = await browserApi.stories.update(storyId, { pricing: parsed.data });
      setSaved(story.pricing);
      setMessage({ ok: true, text: 'Pricing saved' });
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : 'Pricing was not saved.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4" aria-labelledby="pricing-h">
      <h2 id="pricing-h" className="text-[15px] font-bold">
        Pricing
      </h2>
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">Who can read it</legend>
        {OPTIONS.map((o) => (
          <label key={o.key} className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-ground">
            <input
              type="radio"
              name="access"
              value={o.key}
              checked={access === o.key}
              onChange={() => setAccess(o.key)}
              className="mt-1 size-4 accent-ember"
            />
            <span>
              <span className="block text-sm font-semibold">{o.label}</span>
              <span className="block text-[12px] text-muted">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>

      {access !== 'free' && (
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-semibold text-muted">Price (₦)</span>
            <input
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="h-10 w-28 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
            />
          </label>
          {access === 'preview' && (
            <label className="flex flex-col gap-1.5 text-[13px]">
              <span className="font-semibold text-muted">Free segments</span>
              <input
                type="number"
                min={1}
                max={Math.max(1, segmentCount - 1)}
                value={free}
                onChange={(e) => setFree(e.target.value)}
                className="h-10 w-24 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink"
              />
            </label>
          )}
        </div>
      )}

      {access !== 'free' && (
        <p className="text-[12px] text-muted">
          {formatMoney(STORY_PRICE_MIN_MINOR.toString())} to {formatMoney(STORY_PRICE_MAX_MINOR.toString())}. You keep 80% after the payment
          provider&apos;s fee; earnings are available to withdraw 3 days after each sale.
        </p>
      )}
      {!parsed.success && (
        <p className="text-[12px] font-semibold text-ember-text">{parsed.error.issues[0]?.message}</p>
      )}
      {tooMuchFree && (
        <p className="text-[12px] font-semibold text-ember-text">
          The story has {segmentCount} segments. Keep the free preview shorter than that.
        </p>
      )}
      {message && (
        <p role="status" className={`text-[12px] font-semibold ${message.ok ? 'text-[#2F5D50]' : 'text-ember-text'}`}>
          {message.text}
        </p>
      )}
      <button
        type="button"
        onClick={() => void submit()}
        disabled={!storyId || !parsed.success || tooMuchFree || !changed || busy}
        className="h-10 self-start rounded-full bg-ink px-4 text-[13px] font-bold text-white disabled:opacity-40"
      >
        {busy ? 'Saving…' : 'Save pricing'}
      </button>
      {!storyId && <p className="text-[12px] text-muted">Start writing first; pricing is saved with the draft.</p>}
    </section>
  );
}
