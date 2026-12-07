'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from '../admin-errors';

/** Runs the ledger check now (it also runs nightly). Audited. */
export function RunReconciliation() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await browserApi.admin.payments.runReconciliation();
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
        onClick={() => void run()}
        disabled={busy}
        className="h-9 rounded-full border border-line-strong bg-surface px-4 text-[13px] font-bold text-ink disabled:opacity-60"
      >
        {busy ? 'Checking…' : 'Run now'}
      </button>
      {error && (
        <p role="alert" className="text-[12px] font-semibold text-ember-text">
          {error}
        </p>
      )}
    </div>
  );
}
