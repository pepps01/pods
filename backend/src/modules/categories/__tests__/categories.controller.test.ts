import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { CategoryListResponse, ErrorBody } from '@pods/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorFilter } from '../../../platform/http/error.filter';
import { CategoriesController } from '../controllers/categories.controller';
import { CATEGORIES_REPOSITORY } from '../repositories/categories.repository';
import { InMemoryCategoriesRepository } from '../repositories/categories.repository.memory';
import { CategoriesService } from '../services/categories.service';

describe('CategoriesController (HTTP)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [
        CategoriesService,
        {
          provide: CATEGORIES_REPOSITORY,
          useValue: new InMemoryCategoriesRepository([
            { id: '0193a1b2-0000-7000-8000-000000000001', name: 'Fiction', slug: 'fiction', sortOrder: 0 },
          ]),
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.useGlobalFilters(new ErrorFilter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(() => app.close());

  it('GET /categories returns the list contract', async () => {
    const res = await app.inject({ method: 'GET', url: '/categories' });
    expect(res.statusCode).toBe(200);
    const body = CategoryListResponse.parse(res.json());
    expect(body.items).toEqual([{ id: '0193a1b2-0000-7000-8000-000000000001', name: 'Fiction', slug: 'fiction' }]);
  });

  it('GET /categories/:slug returns the error contract for an unknown slug', async () => {
    const res = await app.inject({ method: 'GET', url: '/categories/missing' });
    expect(res.statusCode).toBe(404);
    expect(ErrorBody.parse(res.json()).error.code).toBe('not_found');
  });
});
