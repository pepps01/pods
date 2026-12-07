import 'server-only';
import { ApiError } from '@pods/api-client';
import type { MeResponse } from '@pods/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { serverApi } from './api';

const ACCESS = 'pods_at';
const REFRESH = 'pods_rt';

/**
 * The signed-in user, or null. When the access token has expired but a refresh cookie
 * exists, this redirects through /session/refresh, which rotates the tokens and comes back.
 */
export async function getSessionUser(returnTo: string): Promise<MeResponse | null> {
  const jar = await cookies();
  if (!jar.has(ACCESS) && !jar.has(REFRESH)) return null;
  try {
    return await (await serverApi()).me({ cache: 'no-store' });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && jar.has(REFRESH)) {
      redirect(`/session/refresh?next=${encodeURIComponent(returnTo)}`);
    }
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null;
    throw e;
  }
}

/** For pages that need a user: sends visitors to /login and comes back afterwards. */
export async function requireUser(returnTo: string): Promise<MeResponse> {
  const user = await getSessionUser(returnTo);
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}

/** Cheap check (no API call): does the browser hold session cookies at all? */
export async function hasSessionCookie(): Promise<boolean> {
  const jar = await cookies();
  return jar.has(ACCESS) || jar.has(REFRESH);
}
