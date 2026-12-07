'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

export function LogoutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await browserApi.auth.logout().catch(() => undefined);
        router.replace('/');
        router.refresh();
      }}
      className={
        className ??
        'h-11 rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold disabled:opacity-60'
      }
    >
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
