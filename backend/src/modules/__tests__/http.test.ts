// HTTP-level tests: routing, guards, validation pipes, the error filter and security headers,
// with services replaced by stubs (no database, Redis or broker).
import 'reflect-metadata';
import cookie from '@fastify/cookie';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TokenRevocationService } from '../../platform/auth/token-revocation.service';
import { TokenService } from '../../platform/auth/token.service';
import { ENV } from '../../platform/config/config.module';
import { ValidationError } from '../../platform/http/app-error';
import { ErrorFilter } from '../../platform/http/error.filter';
import { registerSecurityHeaders } from '../../platform/http/security-headers';
import { AnalyticsController } from '../analytics/controllers/analytics.controller';
import { AnalyticsService } from '../analytics/services/analytics.service';
import { AccountController } from '../auth/controllers/account.controller';
import { AuthController } from '../auth/controllers/auth.controller';
import { AccountService } from '../auth/services/account.service';
import { AuthService } from '../auth/services/auth.service';
import { MediaController } from '../media/controllers/media.controller';
import { MediaService } from '../media/services/media.service';
import { FakeRevocations, testEnv, tokenService } from './fakes';

const READER = '0193a1b2-0000-7000-8000-00000000000b';
const MEDIA = '0193a1b2-0000-7000-8000-000000000001';

const me = {
  id: READER,
  email: 'bola@example.com',
  role: 'reader' as const,
  status: 'active' as const,
  emailVerifiedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  profile: { username: 'bola', displayName: 'Bola', bio: null, avatarMediaId: null, interests: [] },
};

describe('HTTP', () => {
  let app: NestFastifyApplication;
  let bearer: string;
  const account = {
    updateProfile: vi.fn(async () => me),
    forgotPassword: vi.fn(async () => undefined),
    exportData: vi.fn(async () => ({ account: { id: READER } })),
    sendVerification: vi.fn(async () => undefined),
  };
  const analytics = { ingest: vi.fn(async () => 2), storyStats: vi.fn() };
  const media = { publicUrl: vi.fn(async () => 'https://cdn.test/cover/x.jpg'), createUpload: vi.fn(), complete: vi.fn() };

  beforeAll(async () => {
    const tokens = tokenService();
    bearer = (await tokens.signAccess({ id: READER, role: 'reader' })).token;
    const mod = await Test.createTestingModule({
      controllers: [AuthController, AccountController, MediaController, AnalyticsController],
      providers: [
        { provide: ENV, useValue: testEnv },
        { provide: TokenService, useValue: tokens },
        { provide: TokenRevocationService, useValue: new FakeRevocations() },
        { provide: AuthService, useValue: {} },
        { provide: AccountService, useValue: account },
        { provide: AnalyticsService, useValue: analytics },
        { provide: MediaService, useValue: media },
      ],
    }).compile();
    app = mod.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.register(cookie as never);
    registerSecurityHeaders(app.getHttpAdapter().getInstance(), { hsts: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ErrorFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(() => app.close());

  const inject = (opts: { method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; url: string; payload?: unknown; headers?: Record<string, string> }) =>
    app.inject({ ...opts, url: `/api/v1${opts.url}` } as never) as unknown as Promise<{
      statusCode: number;
      headers: Record<string, string>;
      json: () => { error?: { code: string; fields?: Record<string, string[]> } } & Record<string, unknown>;
    }>;

  it('refuses anonymous callers with the contract error body and security headers', async () => {
    const r = await inject({ method: 'GET', url: '/me/export' });
    expect(r.statusCode).toBe(401);
    expect(r.json().error?.code).toBe('unauthorized');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['strict-transport-security']).toContain('max-age=');
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('validates bodies before the service runs', async () => {
    const r = await inject({ method: 'PATCH', url: '/me/profile', payload: { bio: 'x'.repeat(500) }, headers: { authorization: `Bearer ${bearer}` } });
    expect(r.statusCode).toBe(422);
    expect(r.json().error?.fields?.bio).toBeTruthy();
    expect(account.updateProfile).not.toHaveBeenCalled();
  });

  it('updates the profile for a signed-in caller and returns the Me view', async () => {
    const r = await inject({ method: 'PATCH', url: '/me/profile', payload: { displayName: 'Bola A.' }, headers: { authorization: `Bearer ${bearer}` } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ id: READER, username: 'bola', avatarMediaId: null, interests: [] });
  });

  it('blocks cookie-authenticated writes from another site (CSRF)', async () => {
    const r = await inject({
      method: 'PATCH',
      url: '/me/profile',
      payload: { displayName: 'Evil' },
      headers: { cookie: `pods_at=${bearer}`, origin: 'https://evil.example' },
    });
    expect(r.statusCode).toBe(403);
  });

  it('passes service errors through as field errors', async () => {
    account.updateProfile.mockRejectedValueOnce(new ValidationError({ avatarMediaId: ['Upload the image first'] }));
    const r = await inject({ method: 'PATCH', url: '/me/profile', payload: { avatarMediaId: MEDIA }, headers: { authorization: `Bearer ${bearer}` } });
    expect(r.statusCode).toBe(422);
    expect(r.json().error?.fields?.avatarMediaId).toEqual(['Upload the image first']);
  });

  it('answers forgot-password the same way for every email', async () => {
    const r = await inject({ method: 'POST', url: '/auth/password/forgot', payload: { email: 'Nobody@Example.com' } });
    expect(r.statusCode).toBe(202);
    expect(r.json()).toEqual({ ok: true });
    expect(account.forgotPassword).toHaveBeenCalledWith('nobody@example.com', expect.any(String));
  });

  it('takes anonymous analytics batches', async () => {
    const storyId = '0193a1b2-0000-7000-8000-0000000000a1';
    const r = await inject({ method: 'POST', url: '/analytics/events', payload: { anonId: 'anon-12345', events: [{ event: 'story_open', storyId }] } });
    expect(r.statusCode).toBe(202);
    expect(analytics.ingest).toHaveBeenCalledWith(null, 'anon-12345', [{ event: 'story_open', storyId }], expect.any(String));
  });

  it('keeps story stats to writers', async () => {
    const r = await inject({ method: 'GET', url: '/studio/stories/0193a1b2-0000-7000-8000-0000000000a1/stats', headers: { authorization: `Bearer ${bearer}` } });
    expect(r.statusCode).toBe(403);
    expect(analytics.storyStats).not.toHaveBeenCalled();
  });

  it('redirects public images with a long cache', async () => {
    const r = await inject({ method: 'GET', url: `/media/${MEDIA}` });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('https://cdn.test/cover/x.jpg');
    expect(r.headers['cache-control']).toContain('immutable');
  });
});
