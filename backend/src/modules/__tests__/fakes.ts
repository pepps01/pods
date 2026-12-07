// Shared fakes for service tests: no database, Redis or real hashing.
import type { Actor } from '../../platform/auth/actor';
import type { PasswordHasher } from '../../platform/auth/password';
import type { TokenRevocationService } from '../../platform/auth/token-revocation.service';
import { TokenService } from '../../platform/auth/token.service';
import type { Env } from '../../platform/config/env';
import type { Tx, UnitOfWork } from '../../platform/db/tx';
import type { RateLimiter } from '../../platform/redis/rate-limiter';

export const testEnv = {
  JWT_SECRET: 'test-secret-test-secret-test-secret-123',
  ACCESS_TOKEN_TTL_SECONDS: 900,
  REFRESH_TOKEN_TTL_DAYS: 30,
  WEB_ORIGIN: 'http://localhost:3000',
} as Env;

export const fakeUow: UnitOfWork = { run: (work) => work({} as Tx) };

export const fakeHasher: PasswordHasher = {
  hash: async (p) => `hashed:${p}`,
  verify: async (h, p) => h === `hashed:${p}`,
};

export const noLimits = { consume: async () => undefined } as unknown as RateLimiter;

export class FakeRevocations {
  readonly revoked = new Set<string>();
  async revokeAccessTokens(userId: string) {
    this.revoked.add(userId);
  }
  async isRevoked(userId: string) {
    return this.revoked.has(userId);
  }
}
export const asRevocations = (f: FakeRevocations) => f as unknown as TokenRevocationService;

export const tokenService = () => new TokenService(testEnv);

export const meta = { ip: '127.0.0.1', userAgent: 'vitest' };

export const actor = (id: string, role: Actor['role'] = 'admin'): Actor => ({ id, role });
