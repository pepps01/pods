'use client';

import { ApiError } from '@pods/api-client';
import { formatMoney, type PaymentResult } from '@pods/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi } from '@/lib/browser-api';

const POLL_MS = 1500;
const MAX_POLLS = 20;

const storyPath = (s: NonNullable<PaymentResult['story']>) => `/s/${s.slug ?? s.id}`;

/** Waits for the API to confirm the charge (webhook or server-side verify), then moves on. */
export function PaymentStatusView({ reference, fromApp }: { reference: string; fromApp: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<PaymentResult | null>(null);
  const [state, setState] = useState<'checking' | 'slow' | 'error' | 'signed-out'>('checking');
  const appLink = `pods://payments/return?reference=${encodeURIComponent(reference)}`;

  // Paid from the app: hand straight back to it; the app confirms the payment itself.
  useEffect(() => {
    if (fromApp && reference) window.location.assign(appLink);
  }, [fromApp, reference, appLink]);

  useEffect(() => {
    if (!reference) return;
    let live = true;
    let polls = 0;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      try {
        const r = await browserApi.payments.result(reference);
        if (!live) return;
        setResult(r);
        if (r.status !== 'initiated') return;
      } catch (e) {
        if (live) setState(e instanceof ApiError && e.status === 401 ? 'signed-out' : 'error');
        return;
      }
      if (++polls >= MAX_POLLS) return setState('slow');
      timer = setTimeout(() => void check(), POLL_MS);
    };
    void check();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [reference]);

  // A paid unlock goes straight back into the story.
  useEffect(() => {
    if (fromApp || result?.status !== 'succeeded' || result.kind !== 'purchase' || !result.story) return;
    const t = setTimeout(() => router.replace(storyPath(result.story!)), 1200);
    return () => clearTimeout(t);
  }, [result, router, fromApp]);

  const back = result?.story ? storyPath(result.story) : result ? `/u/${result.creator.username}` : '/';
  const btn = 'mt-5 inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-bold text-on-ink no-underline hover:text-on-ink';

  if (fromApp) {
    return (
      <>
        <h1 className="text-xl font-black">Back to the Pods app</h1>
        <p className="mt-2 text-sm text-muted">Your payment is being confirmed. The app shows the result.</p>
        <a href={appLink} className={btn}>
          Open Pods
        </a>
      </>
    );
  }
  if (state === 'signed-out') {
    return (
      <>
        <h1 className="text-xl font-black">Sign in to see this payment</h1>
        <p className="mt-2 text-sm text-muted">Paid in the Pods app? Go back to the app; it confirms the payment there.</p>
        <Link href={`/login?next=${encodeURIComponent(`/payments/return?reference=${reference}`)}`} className={btn}>
          Sign in
        </Link>
      </>
    );
  }
  if (!reference || state === 'error') {
    return (
      <>
        <h1 className="text-xl font-black">We could not find that payment</h1>
        <p className="mt-2 text-sm text-muted">If you were charged, it will show up shortly. Contact support if it does not.</p>
        <Link href="/" className={btn}>
          Go home
        </Link>
      </>
    );
  }
  if (!result || result.status === 'initiated') {
    return (
      <>
        <h1 className="text-xl font-black" role="status">
          {state === 'slow' ? 'Still waiting for your bank' : 'Confirming your payment…'}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {state === 'slow'
            ? 'This can take a few minutes. You can leave this page; the story unlocks as soon as the payment is confirmed.'
            : 'This usually takes a few seconds.'}
        </p>
        {state === 'slow' && (
          <Link href={back} className={btn}>
            Back to the story
          </Link>
        )}
      </>
    );
  }
  const amount = formatMoney(result.amountMinor, result.currency);
  if (result.status === 'succeeded') {
    return result.kind === 'purchase' ? (
      <>
        <h1 className="text-xl font-black">Unlocked</h1>
        <p className="mt-2 text-sm text-muted">
          You paid {amount} for {result.story?.title || 'the story'}. It is yours to read any time.
        </p>
        <Link href={back} className={btn}>
          Keep reading
        </Link>
      </>
    ) : (
      <>
        <h1 className="text-xl font-black">Thank you</h1>
        <p className="mt-2 text-sm text-muted">
          Your {amount} tip is on its way to {result.creator.displayName}.
        </p>
        <Link href={back} className={btn}>
          {result.story ? 'Back to the story' : `Back to ${result.creator.displayName}`}
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-xl font-black">Payment did not go through</h1>
      <p className="mt-2 text-sm text-muted">You were not charged {amount}. Try again, or use another card or bank.</p>
      <Link href={back} className={btn}>
        Back
      </Link>
    </>
  );
}
