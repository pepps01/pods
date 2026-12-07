import { type NextRequest, NextResponse } from 'next/server';

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';

/** Only same-site relative paths, so `next` can't redirect to another site. */
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

/**
 * Rotates the session from a Server Component render: calls the API with the refresh
 * cookie, copies the new Set-Cookie headers onto a redirect back to `next`.
 */
export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get('next'));
  const res = await fetch(`${API_URL}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: req.headers.get('cookie') ?? '' },
    body: '{}',
    cache: 'no-store',
  }).catch(() => null);

  const target = res?.ok ? next : `/login?next=${encodeURIComponent(next)}`;
  const out = NextResponse.redirect(new URL(target, req.url));
  for (const c of res?.headers.getSetCookie() ?? []) out.headers.append('set-cookie', c);
  return out;
}
