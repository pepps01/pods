'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserApi } from '@/lib/browser-api';

/** Fired by the notifications page once it marks everything read. */
export const NOTIFICATIONS_READ_EVENT = 'pods:notifications-read';
const POLL_MS = 60_000;

/**
 * Unread notification count on the bell. Polls while the tab is visible and refreshes
 * on navigation; renders nothing for visitors or when there is nothing new.
 */
export function UnreadBadge({ enabled, className = '' }: { enabled: boolean; className?: string }) {
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      browserApi.notifications
        .unreadCount()
        .then((r) => live && setCount(r.count))
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, POLL_MS);
    const cleared = () => setCount(0);
    document.addEventListener('visibilitychange', load);
    window.addEventListener(NOTIFICATIONS_READ_EVENT, cleared);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, cleared);
    };
  }, [enabled, pathname]);

  if (!enabled || count === 0) return null;
  return (
    <span
      className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ember px-1 text-[11px] font-bold leading-none text-white ${className}`}
    >
      {count > 99 ? '99+' : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}
