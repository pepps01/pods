import type { FastifyInstance } from 'fastify';

/**
 * Security headers for every API response (M9 security review). The API serves JSON, plus the
 * dev-only fake checkout page, which is why the strict CSP is only set on JSON.
 */
export function registerSecurityHeaders(app: FastifyInstance, opts: { hsts: boolean }) {
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (opts.hsts) reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    const type = String(reply.getHeader('content-type') ?? '');
    if (type.startsWith('application/json')) reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    reply.removeHeader('x-powered-by');
    return payload;
  });
}
