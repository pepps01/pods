import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env';
import { memoryBus, topicMatches } from '../mq/memory-bus';
import { memoryRedis } from '../redis/memory-redis';

const flush = () => new Promise((r) => setImmediate(r));

describe('topicMatches (AMQP topic rules)', () => {
  it.each([
    ['story.published', 'story.published', true],
    ['story.*', 'story.published', true],
    ['story.*', 'story.published.extra', false],
    ['story.#', 'story', true],
    ['story.#', 'story.published.extra', true],
    ['#', 'anything.at.all', true],
    ['#.liked', 'story.liked', true],
    ['*.liked', 'story.comment.liked', false],
    ['system.#', 'story.published', false],
  ])('%s vs %s → %s', (pattern, key, expected) => {
    expect(topicMatches(pattern, key)).toBe(expected);
  });
});

describe('memoryBus', () => {
  afterEach(() => memoryBus.reset());

  it('delivers matching events asynchronously with the routing key', async () => {
    const got: { payload: unknown; key: string }[] = [];
    memoryBus.subscribe('q', ['story.*'], async (payload, msg) => {
      got.push({ payload, key: msg.fields.routingKey });
    });
    memoryBus.publish('story.published', { id: 1 }, () => undefined);
    memoryBus.publish('payment.succeeded', { id: 2 }, () => undefined);
    expect(got).toEqual([]); // not delivered synchronously
    await flush();
    expect(got).toEqual([{ payload: { id: 1 }, key: 'story.published' }]);
  });

  it('reports a failing consumer without affecting the others', async () => {
    const onError = vi.fn();
    const ok = vi.fn(async () => undefined);
    memoryBus.subscribe('bad', ['#'], async () => {
      throw new Error('boom');
    });
    memoryBus.subscribe('good', ['#'], ok);
    memoryBus.publish('x.y', {}, onError);
    await flush();
    await flush();
    expect(ok).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith('bad', expect.any(Error));
  });

  it('gives consumers a JSON copy, as a broker would', async () => {
    let seen: unknown;
    memoryBus.subscribe('q', ['#'], async (p) => {
      seen = p;
    });
    const payload = { at: new Date('2026-01-01T00:00:00Z') };
    memoryBus.publish('a', payload, () => undefined);
    await flush();
    expect(seen).toEqual({ at: '2026-01-01T00:00:00.000Z' });
  });
});

describe('memoryRedis', () => {
  afterEach(() => {
    memoryRedis.reset();
    vi.useRealTimers();
  });

  it('counts and expires like the rate limiter needs', async () => {
    vi.useFakeTimers();
    expect(await memoryRedis.incr('rl:k')).toBe(1);
    expect(await memoryRedis.expire('rl:k', 60)).toBe(1);
    expect(await memoryRedis.incr('rl:k')).toBe(2);
    vi.advanceTimersByTime(61_000);
    expect(await memoryRedis.incr('rl:k')).toBe(1); // window over, counter restarts
  });

  it('supports set with EX and get', async () => {
    vi.useFakeTimers();
    await memoryRedis.set('a', '1', 'EX', 10);
    expect(await memoryRedis.get('a')).toBe('1');
    vi.advanceTimersByTime(10_001);
    expect(await memoryRedis.get('a')).toBeNull();
    expect(await memoryRedis.ping()).toBe('PONG');
  });
});

describe('env: optional Redis and RabbitMQ', () => {
  const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(32) };

  it('treats blank URLs as unset', () => {
    const env = loadEnv({ ...base, REDIS_URL: ' ', RABBITMQ_URL: '', RUN_WORKER_IN_API: 'true' });
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.RABBITMQ_URL).toBeUndefined();
  });

  it('refuses the in-process bus when the worker runs in another process', () => {
    expect(() => loadEnv({ ...base })).toThrow(/RABBITMQ_URL/);
  });
});
