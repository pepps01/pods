import cookie from '@fastify/cookie';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuthGuard } from '../../../platform/auth/auth.guard';
import { TokenRevocationService } from '../../../platform/auth/token-revocation.service';
import { TokenService } from '../../../platform/auth/token.service';
import { ENV } from '../../../platform/config/config.module';
import { UNIT_OF_WORK } from '../../../platform/db/tx';
import { ErrorFilter } from '../../../platform/http/error.filter';
import { CATEGORIES_REPOSITORY } from '../../categories/repositories/categories.repository';
import { InMemoryCategoriesRepository } from '../../categories/repositories/categories.repository.memory';
import { CategoriesService } from '../../categories/services/categories.service';
import { FakeRevocations, fakeUow, testEnv } from '../../__tests__/fakes';
import { AdminCategoriesController } from '../controllers/admin-categories.controller';
import { AUDIT_LOG_REPOSITORY } from '../repositories/audit-log.repository';
import { InMemoryAuditLogRepository } from '../repositories/audit-log.repository.memory';
import { AdminCategoriesService } from '../services/admin-categories.service';
import { AuditService } from '../services/audit.service';

describe('Admin routes (HTTP + auth guard)', () => {
  let app: NestFastifyApplication;
  const tokens = new TokenService(testEnv);
  const audit = new InMemoryAuditLogRepository();
  const userId = '0193a1b2-0000-7000-8000-0000000000aa';

  beforeAll(async () => {
    const ref = await Test.createTestingModule({
      controllers: [AdminCategoriesController],
      providers: [
        AdminCategoriesService,
        CategoriesService,
        AuditService,
        AuthGuard,
        { provide: TokenService, useValue: tokens },
        { provide: TokenRevocationService, useValue: new FakeRevocations() },
        { provide: ENV, useValue: testEnv },
        { provide: UNIT_OF_WORK, useValue: fakeUow },
        { provide: CATEGORIES_REPOSITORY, useValue: new InMemoryCategoriesRepository() },
        { provide: AUDIT_LOG_REPOSITORY, useValue: audit },
      ],
    }).compile();
    app = ref.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.register(cookie as never);
    app.useGlobalFilters(new ErrorFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(() => app.close());

  const tokenFor = async (role: 'reader' | 'admin') => (await tokens.signAccess({ id: userId, role })).token;

  it('401 without a token', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/categories' });
    expect(res.statusCode).toBe(401);
  });

  it('403 for a signed-in reader', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/categories',
      headers: { authorization: `Bearer ${await tokenFor('reader')}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('lets an admin create a category, and audits it', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/categories',
      headers: { authorization: `Bearer ${await tokenFor('admin')}` },
      payload: { name: 'Sci-fi', slug: 'sci-fi' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Sci-fi', slug: 'sci-fi', sortOrder: 0 });
    expect(audit.entries.at(-1)?.action).toBe('category.create');
  });

  it('blocks cookie-authenticated writes from another origin (CSRF)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/categories',
      headers: { cookie: `pods_at=${await tokenFor('admin')}`, origin: 'https://evil.example' },
      payload: { name: 'Evil', slug: 'evil' },
    });
    expect(res.statusCode).toBe(403);
  });

  it('returns 422 with field errors for an invalid body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/categories',
      headers: { authorization: `Bearer ${await tokenFor('admin')}` },
      payload: { name: 'X', slug: 'Not A Slug!' },
    });
    expect(res.statusCode).toBe(422);
    expect(Object.keys(res.json().error.fields)).toEqual(expect.arrayContaining(['name', 'slug']));
  });
});
