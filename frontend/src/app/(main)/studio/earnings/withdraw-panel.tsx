'use client';

import { ApiError } from '@pods/api-client';
import { formatMoney, MAX_WITHDRAWAL_MINOR, nairaToMinor } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

const errorText = (e: unknown) =>
  e instanceof ApiError ? (e.fields ? Object.values(e.fields).flat().join(' ') : e.message) : 'The withdrawal was not requested. Try again.';

/** Withdraw part or all of the available balance to the saved bank account. */
export function WithdrawPanel({
  availableMinor,
  minMinor,
  currency,
  hasAccount,
  inFlight,
}: {
  availableMinor: string;
  minMinor: string;
  currency: string;
  hasAccount: boolean;
  inFlight: boolean;
}) {
  const router = useRouter();
  const available = BigInt(availableMinor);
  const min = BigInt(minMinor);
  const max = available < MAX_WITHDRAWAL_MINOR ? available : MAX_WITHDRAWAL_MINOR;
  const [amount, setAmount] = useState(() => (max >= min ? (Number(max) / 100).toString() : ''));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const minor = nairaToMinor(amount);
  const value = minor ? BigInt(minor) : null;
  const problem =
    value === null
      ? 'Enter an amount'
      : value < min
        ? `The minimum is ${formatMoney(minMinor, currency)}`
        : value > max
          ? `You can withdraw up to ${formatMoney(max.toString(), currency)}`
          : null;
  const blocked = !hasAccount || inFlight || available < min;

  const submit = async () => {
    if (!minor || problem) return;
    setBusy(true);
    setMessage(null);
    try {
      const w = await browserApi.earnings.withdraw({ amountMinor: minor });
      setMessage(
        w.status === 'paid'
          ? { ok: true, text: `${formatMoney(w.amountMinor, currency)} has been paid to your bank.` }
          : w.status === 'failed'
            ? { ok: false, text: `${w.failureReason ?? 'The bank did not accept it'}. The money is back in your balance.` }
            : { ok: true, text: `${formatMoney(w.amountMinor, currency)} is on its way to your bank.` },
      );
      setConfirming(false);
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="withdraw-h" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
      <h2 id="withdraw-h" className="text-[15px] font-bold">
        Withdraw
      </h2>
      {!hasAccount ? (
        <p className="text-sm text-muted">Add the bank account you want to be paid into first.</p>
      ) : inFlight ? (
        <p className="text-sm text-muted">A withdrawal is on its way. You can request another once it arrives.</p>
      ) : available < min ? (
        <p className="text-sm text-muted">
          You can withdraw once you have {formatMoney(minMinor, currency)} available. You have {formatMoney(availableMinor, currency)}.
        </p>
      ) : null}

      {!blocked && (
        <>
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-semibold text-muted">Amount (₦)</span>
            <span className="flex gap-2">
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setConfirming(false);
                }}
                aria-invalid={!!problem}
                className="h-11 w-40 rounded-xl border border-line bg-surface px-3 text-[15px] tabular-nums outline-none focus:border-ink"
              />
              <button
                type="button"
                onClick={() => setAmount((Number(max) / 100).toString())}
                className="h-11 rounded-full border border-line-strong px-4 text-[13px] font-bold"
              >
                All
              </button>
            </span>
          </label>
          {problem && amount && <p className="text-[12px] font-semibold text-ember-text">{problem}</p>}
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void submit()}
                disabled={busy}
                className="h-10 rounded-full bg-ember px-5 text-[13px] font-bold text-night disabled:opacity-60"
              >
                {busy ? 'Sending…' : `Confirm ${minor ? formatMoney(minor, currency) : ''}`}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="h-10 px-3 text-[13px] font-bold text-muted">
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={!!problem}
              className="h-10 self-start rounded-full bg-ink px-5 text-[13px] font-bold text-on-ink disabled:opacity-40"
            >
              Withdraw
            </button>
          )}
          <p className="text-[12px] text-muted">Minimum {formatMoney(minMinor, currency)}. Pods pays the bank transfer fee.</p>
        </>
      )}
      {message && (
        <p role="status" className={`text-[13px] font-semibold ${message.ok ? 'text-success' : 'text-ember-text'}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}
