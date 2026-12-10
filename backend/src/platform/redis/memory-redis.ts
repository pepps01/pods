import type { Redis } from 'ioredis';

/**
 * In-process stand-in for the few Redis commands Pods uses (rate-limit counters and
 * token revocation), used when REDIS_URL is not set. Single instance only: counters and
 * revocations are per process and reset on restart. Module-level so the API and the
 * worker context in one process share it.
 */
const store = new Map<string, { value: string; expiresAt?: number }>();

function live(key: string) {
  const e = store.get(key);
  if (e?.expiresAt !== undefined && e.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return e;
}

// Drop expired keys now and then so the map cannot grow without bound.
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [k, e] of store) if (e.expiresAt !== undefined && e.expiresAt <= now) store.delete(k);
}, 60_000);
sweeper.unref();

export const memoryRedis = {
  async ping() {
    return 'PONG';
  },
  async get(key: string) {
    return live(key)?.value ?? null;
  },
  /** Supports `set(key, value)` and `set(key, value, 'EX', seconds)`. */
  async set(key: string, value: string, mode?: string, ttl?: number) {
    const expiresAt = mode?.toUpperCase() === 'EX' && ttl !== undefined ? Date.now() + ttl * 1000 : undefined;
    store.set(key, { value, expiresAt });
    return 'OK';
  },
  async incr(key: string) {
    const e = live(key);
    const next = (e ? Number(e.value) : 0) + 1;
    store.set(key, { value: String(next), expiresAt: e?.expiresAt });
    return next;
  },
  async expire(key: string, seconds: number) {
    const e = live(key);
    if (!e) return 0;
    e.expiresAt = Date.now() + seconds * 1000;
    return 1;
  },
  disconnect() {
    /* nothing to close */
  },
  /** For tests. */
  reset() {
    store.clear();
  },
};

/** Typed as ioredis so callers stay unchanged; only the commands above exist. */
export const createMemoryRedis = () => memoryRedis as unknown as Redis;
