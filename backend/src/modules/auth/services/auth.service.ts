import { Inject, Injectable } from '@nestjs/common';
import type { LoginRequest, SignupRequest } from '@pods/contracts';
import { uuidv7 } from 'uuidv7';
import { PASSWORD_HASHER, type PasswordHasher } from '../../../platform/auth/password';
import { TokenRevocationService } from '../../../platform/auth/token-revocation.service';
import { TokenService } from '../../../platform/auth/token.service';
import { type Tx, UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { ForbiddenError, UnauthorizedError } from '../../../platform/http/app-error';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import { canSignIn, type User } from '../../users/models/user.model';
import { UsersService } from '../../users/services/users.service';
import type { ClientMeta, Session } from '../models/session.model';
import {
  REFRESH_TOKENS_REPOSITORY,
  type RefreshTokensRepository,
} from '../repositories/refresh-tokens.repository';

const WINDOW = 15 * 60;

@Injectable()
export class AuthService {
  /** Verified against when the email is unknown, so timing doesn't reveal whether an account exists. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly users: UsersService,
    @Inject(REFRESH_TOKENS_REPOSITORY) private readonly refreshTokens: RefreshTokensRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly tokens: TokenService,
    private readonly revocations: TokenRevocationService,
    private readonly limiter: RateLimiter,
  ) {}

  async signup(input: SignupRequest, meta: ClientMeta): Promise<Session> {
    await this.limiter.consume(`signup:ip:${meta.ip}`, 10, 60 * 60);
    const passwordHash = await this.hasher.hash(input.password);
    return this.uow.run(async (tx) => {
      const user = await this.users.register(
        { email: input.email, passwordHash, username: input.username, displayName: input.displayName },
        tx,
      );
      return this.startSession(user, uuidv7(), meta, tx);
    });
  }

  async login(input: LoginRequest, meta: ClientMeta): Promise<Session> {
    await this.limiter.consume(`login:ip:${meta.ip}`, 50, WINDOW);
    await this.limiter.consume(`login:email:${input.email}`, 10, WINDOW);

    const found = await this.users.findCredentials(input.email);
    this.dummyHash ??= this.hasher.hash('not-a-real-password-0000');
    const ok = await this.hasher.verify(found?.passwordHash ?? (await this.dummyHash), input.password);
    if (!found || !ok) throw new UnauthorizedError('Wrong email or password', 'invalid_credentials');
    if (!canSignIn(found.user)) {
      throw new ForbiddenError('This account is suspended. Contact support if you think this is a mistake.');
    }
    return this.uow.run((tx) => this.startSession(found.user, uuidv7(), meta, tx));
  }

  /**
   * Rotates the refresh token. Presenting an already-rotated token means it was copied,
   * so the whole family (every device session from that login) is revoked.
   */
  async refresh(rawToken: string | undefined, meta: ClientMeta): Promise<Session> {
    if (!rawToken) throw new UnauthorizedError('Your session has expired');
    const record = await this.refreshTokens.findByHash(this.tokens.hashRefresh(rawToken));
    if (!record) throw new UnauthorizedError('Your session has expired');

    if (record.revokedAt) {
      await this.refreshTokens.revokeFamily(record.familyId);
      throw new UnauthorizedError('Your session has expired');
    }
    if (record.expiresAt <= new Date()) throw new UnauthorizedError('Your session has expired');

    const user = await this.users.getById(record.userId);
    if (!canSignIn(user)) {
      await this.refreshTokens.revokeFamily(record.familyId);
      throw new ForbiddenError('This account is suspended');
    }

    return this.uow.run(async (tx) => {
      // Conditional revoke: if two requests race with the same token, only one wins.
      if (!(await this.refreshTokens.revoke(record.id, tx))) {
        throw new UnauthorizedError('Your session has expired');
      }
      return this.startSession(user, record.familyId, meta, tx);
    });
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    const record = await this.refreshTokens.findByHash(this.tokens.hashRefresh(rawToken));
    if (record) await this.refreshTokens.revokeFamily(record.familyId);
  }

  /** Signs a user out everywhere, immediately (used on suspension and role changes). */
  async revokeAllSessions(userId: string, tx?: Tx): Promise<void> {
    await this.refreshTokens.revokeAllForUser(userId, tx);
    await this.revocations.revokeAccessTokens(userId);
  }

  /** Starts a session for a user who has already proved who they are. */
  issueSession(user: User, meta: ClientMeta, tx: Tx): Promise<Session> {
    return this.startSession(user, uuidv7(), meta, tx);
  }

  private async startSession(user: User, familyId: string, meta: ClientMeta, tx: Tx): Promise<Session> {
    const refresh = this.tokens.newRefreshToken();
    await this.refreshTokens.create(
      { userId: user.id, tokenHash: refresh.hash, familyId, expiresAt: refresh.expiresAt, userAgent: meta.userAgent },
      tx,
    );
    const access = await this.tokens.signAccess({ id: user.id, role: user.role });
    return {
      user,
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt,
    };
  }
}
