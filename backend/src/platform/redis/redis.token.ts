import type { Redis } from 'ioredis';

/** DI token for the shared ioredis client (own file to avoid an import cycle with the module). */
export const REDIS = Symbol('Redis');
export type { Redis };
