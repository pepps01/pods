import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Env } from '../config/env';
import { ACCESS_COOKIE, REFRESH_COOKIE } from './auth.guard';

/** Mobile apps send this header and get tokens in the body instead of cookies. */
export const isMobileClient = (req: FastifyRequest) => req.headers['x-pods-client'] === 'mobile';

const cookieBase = (env: Env) => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'lax' as const,
  path: '/',
  domain: env.COOKIE_DOMAIN,
});

export interface SessionTokens {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

/** Web gets httpOnly cookies. Returns whether the tokens must go in the body instead (mobile). */
export function deliverSession(tokens: SessionTokens, req: FastifyRequest, reply: FastifyReply, env: Env): boolean {
  if (isMobileClient(req)) return true;
  const base = cookieBase(env);
  void reply.setCookie(ACCESS_COOKIE, tokens.accessToken, { ...base, expires: tokens.accessTokenExpiresAt });
  void reply.setCookie(REFRESH_COOKIE, tokens.refreshToken, { ...base, expires: tokens.refreshTokenExpiresAt });
  return false;
}

export function clearSessionCookies(reply: FastifyReply, env: Env) {
  const base = cookieBase(env);
  void reply.clearCookie(ACCESS_COOKIE, base);
  void reply.clearCookie(REFRESH_COOKIE, base);
}
