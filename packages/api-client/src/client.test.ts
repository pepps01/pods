import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './index.js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('api client', () => {
  it('parses a successful response with its contract', async () => {
    const fetch = vi.fn().mockResolvedValue(
      json(200, { items: [{ id: '0193a1b2-0000-7000-8000-000000000001', name: 'Fiction', slug: 'fiction' }] }),
    );
    const api = createApiClient({ baseUrl: 'http://api', fetch });
    const res = await api.categories.list();
    expect(res.items[0]?.slug).toBe('fiction');
    expect(fetch).toHaveBeenCalledWith('http://api/categories', expect.objectContaining({ method: 'GET' }));
  });

  it('refreshes once on 401 and retries the request', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json(401, { error: { code: 'unauthorized', message: 'expired' } }))
      .mockResolvedValueOnce(json(200, { items: [] }));
    const onUnauthorized = vi.fn().mockResolvedValue(true);
    const api = createApiClient({ baseUrl: 'http://api', fetch, onUnauthorized });
    expect(await api.categories.list()).toEqual({ items: [] });
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('builds query strings and skips empty values', async () => {
    const fetch = vi.fn().mockResolvedValue(json(200, { items: [], nextCursor: null }));
    const api = createApiClient({ baseUrl: 'http://api', fetch });
    await api.admin.users.list({ q: 'ada', role: undefined, limit: 10 });
    expect(fetch.mock.calls[0]![0]).toBe('http://api/admin/users?q=ada&limit=10');
  });

  it('turns the error body into an ApiError', async () => {
    const fetch = vi.fn().mockResolvedValue(json(404, { error: { code: 'not_found', message: 'nope' } }));
    const api = createApiClient({ baseUrl: 'http://api', fetch });
    await expect(api.health()).rejects.toMatchObject(new ApiError(404, 'not_found', 'nope'));
  });
});
