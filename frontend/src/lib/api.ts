import 'server-only';
import { createApiClient } from '@pods/api-client';
import { cookies, headers } from 'next/headers';

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';

/**
 * Server-side client for Server Components. Forwards the visitor's cookies, so calls run
 * as the signed-in user. It never refreshes tokens itself: pages redirect through
 * /session/refresh instead, because only a route handler can set cookies.
 */
export async function serverApi() {
  const jar = await cookies();
  const h = await headers();
  const cookieHeader = jar
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
  return createApiClient({
    baseUrl: API_URL,
    headers: {
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
      ...(h.get('x-forwarded-for') ? { 'x-forwarded-for': h.get('x-forwarded-for')! } : {}),
    },
  });
}

/** Anonymous server client (public data that can be cached). */
export const publicApi = createApiClient({ baseUrl: API_URL });
