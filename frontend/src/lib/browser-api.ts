'use client';

import { createApiClient } from '@pods/api-client';

let refreshing: Promise<boolean> | null = null;

/** Browser client. Calls go to /api/v1 on the web origin (proxied to the API). */
export const browserApi = createApiClient({
  baseUrl: '/api/v1',
  // One shared refresh for concurrent 401s, so the rotating refresh token is used once.
  onUnauthorized: () => {
    refreshing ??= fetch('/api/v1/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  },
});
