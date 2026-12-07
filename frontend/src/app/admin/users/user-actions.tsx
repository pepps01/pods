'use client';

import { ApiError } from '@pods/api-client';
import type { AdminUser, AdminUserPatch, Role } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { browserApi } from '@/lib/browser-api';

type Pending = { patch: Omit<AdminUserPatch, 'reason'>; title: string; confirm: string; danger?: boolean };

/**
 * Row actions. Every change asks for a reason (it goes to the audit log), and the
 * user is signed out everywhere so the change applies at once.
 */
export function UserActions({ user }: { user: AdminUser }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = (p: Pending) => {
    setPending(p);
    setError(null);
    dialog.current?.showModal();
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pending) return;
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
    setBusy(true);
    try {
      await browserApi.admin.users.update(user.id, { ...pending.patch, reason });
      dialog.current?.close();
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields?.reason?.[0] ?? err.message) : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <label className="sr-only" htmlFor={`role-${user.id}`}>
        Role for @{user.username}
      </label>
      <select
        id={`role-${user.id}`}
        value={user.role}
        onChange={(e) => {
          const role = e.target.value as Role;
          open({
            patch: { role },
            title: `Make @${user.username} ${role === 'admin' ? 'an admin' : `a ${role}`}?`,
            confirm: 'Change role',
            danger: role === 'admin',
          });
        }}
        className="h-9 rounded-full border border-line-strong bg-surface px-3 text-[13px] font-semibold"
      >
        <option value="reader">Reader</option>
        <option value="creator">Creator</option>
        <option value="admin">Admin</option>
      </select>
      {user.status === 'active' ? (
        <button
          type="button"
          onClick={() =>
            open({
              patch: { status: 'suspended' },
              title: `Suspend @${user.username}?`,
              confirm: 'Suspend account',
              danger: true,
            })
          }
          className="h-9 rounded-full border border-ember-text px-3.5 text-[13px] font-bold text-ember-text"
        >
          Suspend
        </button>
      ) : (
        <button
          type="button"
          onClick={() =>
            open({ patch: { status: 'active' }, title: `Reactivate @${user.username}?`, confirm: 'Reactivate' })
          }
          className="h-9 rounded-full border border-line-strong px-3.5 text-[13px] font-semibold"
        >
          Reactivate
        </button>
      )}

      <dialog
        ref={dialog}
        onClose={() => setPending(null)}
        className="m-auto w-[min(92vw,460px)] rounded-[18px] border border-line p-0 text-left backdrop:bg-black/50"
      >
        <form onSubmit={submit} className="flex flex-col gap-4 p-6">
          <h2 className="text-xl font-black">{pending?.title}</h2>
          <p className="text-sm text-body">
            {user.displayName} will be signed out on every device. The change and your reason are written to the
            audit log.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] font-semibold text-muted">Reason (required)</span>
            <textarea
              name="reason"
              required
              minLength={3}
              maxLength={500}
              className="min-h-[80px] resize-y rounded-xl border border-line p-3 text-sm outline-none focus:border-ink"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm font-semibold text-ember-text">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="h-11 rounded-full border border-line-strong px-5 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`h-11 rounded-full px-5 text-sm font-bold disabled:opacity-60 ${
                pending?.danger ? 'bg-danger text-white' : 'bg-ink text-on-ink'
              }`}
            >
              {busy ? 'Saving…' : pending?.confirm}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
