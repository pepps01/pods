import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { REDIS, type Redis } from '../redis/redis.token';

/**
 * Access JWTs are stateless, so a role change or suspension would otherwise take up to
 * one token lifetime to apply. Revoking stores "tokens issued before now are invalid"
 * for that user in Redis, for as long as an access token can live.
 */
@Injectable()
export class TokenRevocationService {
  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private key(userId: string) {
    return `auth:invalid-before:${userId}`;
  }

  async revokeAccessTokens(userId: string): Promise<void> {
    const nowSec = Math.floor(Date.now() / 1000);
    await this.redis.set(this.key(userId), String(nowSec), 'EX', this.env.ACCESS_TOKEN_TTL_SECONDS + 60);
  }

  async isRevoked(userId: string, issuedAtSec: number): Promise<boolean> {
    const v = await this.redis.get(this.key(userId));
    // `<=`: a token issued in the same second as the revocation is treated as revoked.
    return v !== null && issuedAtSec <= Number(v);
  }
}
