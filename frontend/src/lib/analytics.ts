'use client';

import type { AnalyticsEvent } from '@pods/contracts';

// Reader events for creator stats, batched. Best effort: lost events only blur the stats.

const KEY = 'pods.anonId';
const FLUSH_MS = 5000;
const queue: AnalyticsEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function anonId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID().replaceAll('-', '');
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return 'no-storage-0000';
  }
}

function flush(keepalive = false) {
  clearTimeout(timer);
  timer = undefined;
  while (queue.length) {
    const events = queue.splice(0, 50);
    void fetch('/api/v1/analytics/events', {
      method: 'POST',
      credentials: 'include',
      keepalive,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ anonId: anonId(), events }),
    }).catch(() => undefined);
  }
}

export function track(event: Omit<AnalyticsEvent, 'at'>) {
  queue.push({ ...event, at: new Date().toISOString() });
  if (!listening && typeof window !== 'undefined') {
    listening = true;
    window.addEventListener('pagehide', () => flush(true));
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(true));
  }
  if (queue.length >= 50) flush();
  else timer ??= setTimeout(() => flush(), FLUSH_MS);
}
