import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { PASSWORD_HASHER, type PasswordHasher } from '../../../platform/auth/password';
import { ENV, type Env } from '../../../platform/config/config.module';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { AppError, ConflictError, UnauthorizedError, ValidationError } from '../../../platform/http/app-error';
import { MAILER, type MailerPort } from '../../../platform/mail/mail.port';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import { MediaService } from '../../media/services/media.service';
import { EarningsService } from '../../payments/services/earnings.service';
import type { ProfilePatch, User } from '../../users/models/user.model';
import { UsersService } from '../../users/services/users.service';
import {
  type AccountExport,
  type AccountTokenPurpose,
  type MailContent,
  resetPasswordMail,
  TOKEN_TTL_MS,
  verifyEmailMail,
} from '../models/account.model';
import type { ClientMeta, Session } from '../models/session.model';
import { ACCOUNT_DATA_REPOSITORY, type AccountDataRepository } from '../repositories/account-data.repository';
import { ACCOUNT_TOKENS_REPOSITORY, type AccountTokensRepository } from '../repositories/account-tokens.repository';
import { AuthService } from './auth.service';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export class EmailNotVerifiedError extends AppError {
  constructor() {
    super('email_not_verified', 'Confirm your email address first. We can send the link again.', 403);
  }
}

export class BalanceRemainingError extends AppError {
  constructor() {
    super(
      'balance_remaining',
      'You still have earnings or a withdrawal on its way. Withdraw everything (or wait for it to arrive) before deleting your account.',
      409,
    );
  }
}

/**
 * Account self-service (M1): email verification, password reset and change, profile edits,
 * creator mode, data export and deletion (M9, NDPR). Links are one-time; only a hash is stored.
 */
@Injectable()
export class AccountService {
  private readonly log = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly media: MediaService,
    private readonly earnings: EarningsService,
    @Inject(ACCOUNT_TOKENS_REPOSITORY) private readonly tokens: AccountTokensRepository,
    @Inject(ACCOUNT_DATA_REPOSITORY) private readonly data: AccountDataRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    @Inject(MAILER) private readonly mailer: MailerPort,
    @Inject(ENV) private readonly env: Env,
    private readonly limiter: RateLimiter,
  ) {}

  private async issue(user: User, purpose: AccountTokenPurpose, now: Date): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.uow.run(async (tx) => {
      await this.tokens.voidAll(user.id, purpose, now, tx);
      await this.tokens.create(
        { userId: user.id, purpose, tokenHash: hash(token), email: user.email, expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
        tx,
      );
    });
    return token;
  }

  /** Mail failures are logged, never shown: the person can ask for the link again. */
  private async mail(to: string, content: MailContent) {
    try {
      await this.mailer.send({ to, ...content });
    } catch (e) {
      this.log.error(`mail "${content.subject}" to user failed: ${(e as Error).message}`);
    }
  }

  // ── Email verification ──────────────────────────────────────────────
  async sendVerification(user: User, now = new Date()): Promise<void> {
    if (user.emailVerifiedAt) return;
    const token = await this.issue(user, 'verify_email', now);
    await this.mail(user.email, verifyEmailMail(user.profile.displayName, `${this.env.WEB_ORIGIN}/verify-email?token=${token}`));
  }

  async resendVerification(actor: Actor): Promise<void> {
    await this.limiter.consume(`verify:resend:${actor.id}`, 3, 3600, 'We already sent a few links. Check your inbox, or try again in an hour.');
    await this.sendVerification(await this.users.getById(actor.id));
  }

  async verifyEmail(token: string, now = new Date()): Promise<User> {
    const record = await this.tokens.consume(hash(token), 'verify_email', now);
    if (!record) throw new ValidationError({ token: ['This link has expired or was already used. Ask for a new one.'] });
    if (!(await this.users.markEmailVerified(record.userId, record.email, now))) {
      throw new ValidationError({ token: ['This link was for an older email address. Ask for a new one.'] });
    }
    return this.users.getById(record.userId);
  }

  // ── Passwords ───────────────────────────────────────────────────────
  /** Always succeeds, so it never reveals whether an account exists. */
  async forgotPassword(email: string, ip: string, now = new Date()): Promise<void> {
    await this.limiter.consume(`forgot:ip:${ip}`, 10, 3600);
    await this.limiter.consume(`forgot:email:${email}`, 3, 3600, 'We already sent a few links. Check your inbox, or try again in an hour.');
    const found = await this.users.findCredentials(email);
    if (!found || found.user.status !== 'active') return;
    const token = await this.issue(found.user, 'reset_password', now);
    await this.mail(found.user.email, resetPasswordMail(found.user.profile.displayName, `${this.env.WEB_ORIGIN}/reset-password?token=${token}`));
  }

  /** Signs the account out everywhere. Opening the link also proves the email, so it verifies it. */
  async resetPassword(token: string, password: string, now = new Date()): Promise<void> {
    const passwordHash = await this.hasher.hash(password);
    await this.uow.run(async (tx) => {
      const record = await this.tokens.consume(hash(token), 'reset_password', now, tx);
      if (!record) throw new ValidationError({ token: ['This link has expired or was already used. Ask for a new one.'] });
      await this.users.setPassword(record.userId, passwordHash, tx);
      await this.users.markEmailVerified(record.userId, record.email, now, tx);
      await this.auth.revokeAllSessions(record.userId, tx);
    });
  }

  /** Other devices are signed out; this one gets a fresh session. */
  async changePassword(actor: Actor, current: string, next: string, meta: ClientMeta): Promise<Session> {
    await this.limiter.consume(`password:change:${actor.id}`, 5, 900);
    const existing = await this.users.passwordHash(actor.id);
    if (!existing || !(await this.hasher.verify(existing, current))) {
      throw new ValidationError({ currentPassword: ['That is not your current password'] });
    }
    const passwordHash = await this.hasher.hash(next);
    return this.uow.run(async (tx) => {
      await this.users.setPassword(actor.id, passwordHash, tx);
      await this.auth.revokeAllSessions(actor.id, tx);
      return this.auth.issueSession(await this.users.getById(actor.id, tx), meta, tx);
    });
  }

  // ── Profile and creator mode ────────────────────────────────────────
  async updateProfile(actor: Actor, patch: ProfilePatch): Promise<User> {
    if (patch.avatarMediaId) await this.media.assertUsable(actor.id, patch.avatarMediaId, 'avatar', 'avatarMediaId');
    const cleaned: ProfilePatch = {
      ...patch,
      ...(patch.bio !== undefined ? { bio: patch.bio?.trim() || null } : {}),
      ...(patch.interests ? { interests: [...new Set(patch.interests.map((i) => i.trim().toLowerCase()))] } : {}),
    };
    return this.users.updateProfile(actor.id, cleaned);
  }

  /**
   * Readers switch on creator mode themselves once their email is verified (PRD §5).
   * The role is in the access token, so a new session is issued.
   */
  async becomeCreator(actor: Actor, meta: ClientMeta): Promise<Session> {
    const user = await this.users.getById(actor.id);
    if (user.role !== 'reader') throw new ConflictError('already_creator', 'Your account can already write stories');
    if (!user.emailVerifiedAt) throw new EmailNotVerifiedError();
    return this.uow.run(async (tx) => {
      const updated = await this.users.updateAccess(actor.id, { role: 'creator' }, tx);
      await this.auth.revokeAllSessions(actor.id, tx);
      return this.auth.issueSession(updated, meta, tx);
    });
  }

  // ── Data export and deletion (M9) ───────────────────────────────────
  async exportData(actor: Actor): Promise<AccountExport> {
    await this.limiter.consume(`export:${actor.id}`, 5, 3600, 'You can download your data a few times an hour. Try again later.');
    return this.data.exportFor(actor.id);
  }

  async deleteAccount(actor: Actor, password: string, now = new Date()): Promise<void> {
    await this.limiter.consume(`delete:${actor.id}`, 5, 900);
    const existing = await this.users.passwordHash(actor.id);
    if (!existing || !(await this.hasher.verify(existing, password))) {
      throw new UnauthorizedError('That is not your password', 'invalid_credentials');
    }
    const user = await this.users.getById(actor.id);
    if (user.role === 'admin') throw new ConflictError('admin_account', 'Admin accounts are removed by another admin');
    if (user.role === 'creator') {
      const s = await this.earnings.summary(actor);
      if (s.availableMinor + s.pendingMinor + s.inTransitMinor > 0n) throw new BalanceRemainingError();
    }
    await this.uow.run(async (tx) => {
      await this.data.purge(actor.id, now, tx);
      await this.users.anonymize(actor.id, now, tx);
      await this.auth.revokeAllSessions(actor.id, tx);
    });
    this.log.log(`account ${actor.id} deleted`);
  }
}
