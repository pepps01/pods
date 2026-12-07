'use client';

import type { ModerationAction, ReportTarget } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from './admin-errors';

const COPY: Record<ModerationAction, { label: string; hint: string; danger: boolean }> = {
  hide: { label: 'Hide', hint: 'Readers lose access. The writer sees this reason.', danger: true },
  restore: { label: 'Restore', hint: 'Readers can open it again. The writer sees this reason.', danger: false },
  remove_comment: { label: 'Remove comment', hint: 'The author sees this reason.', danger: true },
  dismiss: { label: 'Dismiss', hint: 'Closes the reports without changing anything.', danger: false },
};

/** A moderation button that asks for a reason inline, then refreshes the page. */
export function ModerateAction({ targetType, targetId, action }: { targetType: ReportTarget; targetId: string; action: ModerationAction }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = COPY[action];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await browserApi.admin.moderate({ targetType, targetId, action, reason });
      setOpen(false);
      setReason('');
      router.refresh();
    } catch (err) {
      setError(adminErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`h-9 rounded-full px-4 text-[13px] font-bold ${c.danger ? 'bg-ember-text text-white' : 'border border-line-strong bg-surface text-ink'}`}
      >
        {c.label}
      </button>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex w-full flex-col gap-2 rounded-tile border border-line bg-ground p-3">
      <label className="flex flex-col gap-1 text-[12px] font-bold">
        Reason for “{c.label.toLowerCase()}”
        <textarea
          autoFocus
          required
          minLength={3}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13px] font-normal outline-none focus:border-line-strong"
        />
        <span className="font-normal text-muted">{c.hint}</span>
      </label>
      {error && (
        <p role="alert" className="text-[12px] font-bold text-ember-text">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || reason.trim().length < 3}
          className={`h-9 rounded-full px-4 text-[13px] font-bold disabled:opacity-50 ${c.danger ? 'bg-ember-text text-white' : 'bg-ink text-white'}`}
        >
          {busy ? 'Saving' : c.label}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 px-3 text-[13px] font-bold text-muted">
          Cancel
        </button>
      </div>
    </form>
  );
}
