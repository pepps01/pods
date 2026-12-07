import { Inject, Injectable } from '@nestjs/common';
import { AppError } from '../http/app-error';
import { REDIS, type Redis } from './redis.token';

export class RateLimitedError extends AppError {
  constructor(message = 'Too many attempts. Wait a few minutes and try again.') {
    super('rate_limited', message, 429);
  }
}

/** Fixed-window counter in Redis. Fails open if Redis is down so sign-in keeps working. */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async consume(key: string, limit: number, windowSeconds: number, message?: string): Promise<void> {
    let count: number;
    try {
      const k = `rl:${key}`;
      count = await this.redis.incr(k);
      if (count === 1) await this.redis.expire(k, windowSeconds);
    } catch {
      return;
    }
    if (count > limit) throw new RateLimitedError(message);
  }
}
