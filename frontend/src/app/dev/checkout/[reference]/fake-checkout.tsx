'use client';

import { ApiError } from '@pods/api-client';
import { formatMoney, type PaymentResult } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi } from '@/lib/browser-api';

/** Development only: choose what the "bank" does. Sends a signed webhook through the API. */
export function FakeCheckout({ reference, callback }: { reference: string; callback: string | null }) {
  const router = useRouter();
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    browserApi.payments
      .fakeCheckout(reference)
      .then(setPayment)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : 'This test payment could not be loaded.'));
  }, [reference]);

  const finish = async (outcome: 'success' | 'failed') => {
    setBusy(true);
    try {
      await browserApi.payments.fakeComplete(reference, outcome);
      // Like a provider: back to the callback URL, but only to our own return page.
      const fallback = `/payments/return?reference=${encodeURIComponent(reference)}`;
      const target = callback ? new URL(callback, window.location.origin) : null;
      router.replace(target && target.origin === window.location.origin && target.pathname === '/payments/return' ? target.pathname + target.search : fallback);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'That did not work.');
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-ember-text">Test checkout · no real money</p>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-bold text-ember-text">
          {error}
        </p>
      ) : !payment ? (
        <p className="mt-3 text-sm text-muted" role="status">
          Loading…
        </p>
      ) : (
        <>
          <h1 className="mt-2 text-3xl font-black">{formatMoney(payment.amountMinor, payment.currency)}</h1>
          <p className="mt-1 text-sm text-muted">
            {payment.kind === 'purchase' ? `Unlock “${payment.story?.title || 'Untitled'}”` : `Tip for ${payment.creator.displayName}`}
          </p>
          {payment.status === 'initiated' ? (
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void finish('success')}
                className="h-12 rounded-full bg-ink text-[15px] font-bold text-on-ink disabled:opacity-50"
              >
                Pay (test)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void finish('failed')}
                className="h-12 rounded-full border border-line-strong text-[15px] font-bold disabled:opacity-50"
              >
                Decline
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm">This payment is already {payment.status}.</p>
          )}
          <p className="mt-5 text-[12px] text-muted">
            Set PAYMENT_PROVIDER=paystack and PAYSTACK_SECRET_KEY in backend/.env to use Paystack&apos;s test checkout instead.
          </p>
        </>
      )}
    </>
  );
}
