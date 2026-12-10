import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ENV, type Env } from '../config/config.module';
import { createMemoryRedis } from './memory-redis';
import { RateLimiter } from './rate-limiter';

import { REDIS } from './redis.token';

export { REDIS };
export type { Redis } from './redis.token';

@Injectable()
export class RedisHealth implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async ping(): Promise<boolean> {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  onApplicationShutdown() {
    this.redis.disconnect();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ENV],
      // No REDIS_URL: in-process store (single instance; see memory-redis.ts).
      useFactory: (env: Env) =>
        env.REDIS_URL
          ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: false })
          : createMemoryRedis(),
    },
    RedisHealth,
    RateLimiter,
  ],
  exports: [REDIS, RedisHealth, RateLimiter],
})
export class RedisModule {}
