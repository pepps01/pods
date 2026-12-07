'use client';

import { formatMoney } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from '../admin-errors';

/** Refunds a paid unlock or tip in full, with a reason. Audited; the reader loses access. */
export function RefundPayment({ id, amountMinor, currency }: { id: string; amountMinor: string; currency: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refund = async () => {
    setBusy(true);
    setError(null);
    try {
      await browserApi.admin.payments.refund(id, { reason });
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(adminErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[12px] font-bold text-ember-text">
        Refund…
      </button>
    );
  }
  return (
    <div className="flex w-56 flex-col gap-2">
      <label className="flex flex-col gap-1 text-[12px]">
        <span className="font-bold">Reason (kept in the audit log)</span>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="h-9 rounded-lg border border-line px-2 text-[13px] outline-none focus:border-ink"
          autoFocus
        />
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void refund()}
          disabled={busy || reason.trim().length < 3}
          className="h-9 rounded-full bg-ink px-3 text-[12px] font-bold text-on-ink disabled:opacity-60"
        >
          {busy ? 'Refunding…' : `Refund ${formatMoney(amountMinor, currency)}`}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-[12px] font-bold text-muted">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[12px] font-semibold text-ember-text">
          {error}
        </p>
      )}
    </div>
  );
}
