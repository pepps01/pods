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

  /** Stored in milliseconds (values from before were seconds; see isRevoked). */
  async revokeAccessTokens(userId: string): Promise<void> {
    await this.redis.set(this.key(userId), String(Date.now()), 'EX', this.env.ACCESS_TOKEN_TTL_SECONDS + 60);
  }

  /**
   * Revoked if issued at or before the revocation. Compared in milliseconds, so the new session
   * that password changes and creator mode start right after revoking stays valid.
   */
  async isRevoked(userId: string, issuedAtMs: number): Promise<boolean> {
    const v = await this.redis.get(this.key(userId));
    if (v === null) return false;
    const raw = Number(v);
    const revokedAtMs = raw < 1e12 ? raw * 1000 + 999 : raw; // old entries were whole seconds
    return issuedAtMs <= revokedAtMs;
  }
}
