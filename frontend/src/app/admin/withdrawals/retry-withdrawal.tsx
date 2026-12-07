'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from '../admin-errors';

/** Sends a stuck withdrawal again, or asks the provider what happened to one in processing. Audited. */
export function RetryWithdrawal({ id, processing }: { id: string; processing: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      await browserApi.admin.payments.retryWithdrawal(id);
      router.refresh();
    } catch (e) {
      setError(adminErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void retry()}
        disabled={busy}
        className="h-9 whitespace-nowrap rounded-full border border-line-strong bg-surface px-4 text-[13px] font-bold text-ink disabled:opacity-60"
      >
        {busy ? 'Working…' : processing ? 'Check status' : 'Send again'}
      </button>
      {error && (
        <p role="alert" className="text-[12px] font-semibold text-ember-text">
          {error}
        </p>
      )}
    </div>
  );
}
