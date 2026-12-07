import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Role } from '@pods/contracts';
import { jwtVerify, SignJWT } from 'jose';
import { ENV, type Env } from '../config/config.module';
import type { Actor } from './actor';

export interface AccessToken {
  token: string;
  expiresAt: Date;
}

export interface VerifiedAccess extends Actor {
  /** Issued-at, seconds since epoch. */
  iat: number;
  /** Issued-at in milliseconds, so a session started right after "sign out everywhere" survives it. */
  issuedAtMs: number;
}

const ISSUER = 'pods-api';
const AUDIENCE = 'pods';

/** Signs and verifies access JWTs (HS256) and creates opaque refresh tokens. */
@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = new TextEncoder().encode(env.JWT_SECRET);
  }

  async signAccess(actor: Actor): Promise<AccessToken> {
    const expiresAt = new Date(Date.now() + this.env.ACCESS_TOKEN_TTL_SECONDS * 1000);
    const token = await new SignJWT({ role: actor.role, ims: Date.now() })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor.id)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(expiresAt)
      .sign(this.key);
    return { token, expiresAt };
  }

  /** Returns null for any invalid, expired or tampered token. */
  async verifyAccess(token: string): Promise<VerifiedAccess | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      const role = payload.role as Role | undefined;
      if (!payload.sub || !role || typeof payload.iat !== 'number') return null;
      // Tokens without `ims` (older ones) count from the start of their issue second.
      const issuedAtMs = typeof payload.ims === 'number' ? payload.ims : payload.iat * 1000;
      return { id: payload.sub, role, iat: payload.iat, issuedAtMs };
    } catch {
      return null;
    }
  }

  newRefreshToken(): { token: string; hash: string; expiresAt: Date } {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    return { token, hash: this.hashRefresh(token), expiresAt };
  }

  hashRefresh(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
