// Shared fakes for service tests: no database, Redis or real hashing.
import type { Actor } from '../../platform/auth/actor';
import type { PasswordHasher } from '../../platform/auth/password';
import type { TokenRevocationService } from '../../platform/auth/token-revocation.service';
import { TokenService } from '../../platform/auth/token.service';
import type { Env } from '../../platform/config/env';
import type { Tx, UnitOfWork } from '../../platform/db/tx';
import type { RateLimiter } from '../../platform/redis/rate-limiter';
import type { StoragePort } from '../../platform/storage/storage.port';
import { InMemoryMediaRepository } from '../media/repositories/media.repository.memory';
import { MediaService } from '../media/services/media.service';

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

/** Storage that "has" every key listed in `uploaded`. */
export class FakeStorage implements StoragePort {
  readonly uploaded = new Set<string>();
  async presignUpload(key: string) {
    return { url: `https://upload.test/${key}`, key, expiresAt: new Date(Date.now() + 300_000) };
  }
  async presignDownload(key: string) {
    return `https://private.test/${key}?sig=1`;
  }
  publicUrl(key: string) {
    return `https://public.test/${key}`;
  }
  async exists(key: string) {
    return this.uploaded.has(key);
  }
}

export const fakeMedia = (repo = new InMemoryMediaRepository(), storage = new FakeStorage()) =>
  new MediaService(repo, storage, noLimits);

export const actor = (id: string, role: Actor['role'] = 'admin'): Actor => ({ id, role });
