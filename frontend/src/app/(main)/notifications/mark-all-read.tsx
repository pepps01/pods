'use client';

import { useEffect } from 'react';
import { NOTIFICATIONS_READ_EVENT } from '@/components/unread-badge';
import { browserApi } from '@/lib/browser-api';

/** Opening the page counts as seeing everything; new ones stay highlighted for this visit. */
export function MarkAllRead({ hasUnread }: { hasUnread: boolean }) {
  useEffect(() => {
    if (!hasUnread) return;
    browserApi.notifications
      .markRead()
      .then(() => window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT)))
      .catch(() => undefined);
  }, [hasUnread]);
  return null;
}
