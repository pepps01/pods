import { beforeEach, describe, expect, it } from 'vitest';
import type { MailerPort, MailMessage } from '../../../platform/mail/mail.port';
import { ConflictError, UnauthorizedError, ValidationError } from '../../../platform/http/app-error';
import type { EarningsService } from '../../payments/services/earnings.service';
import { InMemoryUsersRepository } from '../../users/repositories/users.repository.memory';
import { UsersService } from '../../users/services/users.service';
import { asRevocations, FakeRevocations, fakeHasher, fakeMedia, fakeUow, meta, noLimits, testEnv, tokenService } from '../../__tests__/fakes';
import type { AccountDataRepository } from '../repositories/account-data.repository';
import { InMemoryAccountTokensRepository } from '../repositories/account-tokens.repository.memory';
import { InMemoryRefreshTokensRepository } from '../repositories/refresh-tokens.repository.memory';
import { AccountService, BalanceRemainingError, EmailNotVerifiedError } from '../services/account.service';
import { AuthService } from '../services/auth.service';

const signup = { email: 'ada@example.com', password: 'correct-horse-1', displayName: 'Ada', username: 'ada' };

class FakeMailer implements MailerPort {
  readonly sent: MailMessage[] = [];
  async send(m: MailMessage) {
    this.sent.push(m);
  }
  /** The token from the last link sent. */
  lastToken() {
    return /token=([\w-]+)/.exec(this.sent.at(-1)!.text)![1]!;
  }
}

describe('AccountService', () => {
  let users: InMemoryUsersRepository;
  let auth: AuthService;
  let account: AccountService;
  let mailer: FakeMailer;
  let revocations: FakeRevocations;
  let balance: bigint;
  let purged: string[];

  beforeEach(() => {
    users = new InMemoryUsersRepository();
    mailer = new FakeMailer();
    revocations = new FakeRevocations();
    balance = 0n;
    purged = [];
    const usersService = new UsersService(users);
    auth = new AuthService(usersService, new InMemoryRefreshTokensRepository(), fakeHasher, fakeUow, tokenService(), asRevocations(revocations), noLimits);
    const earnings = { summary: async () => ({ availableMinor: balance, pendingMinor: 0n, inTransitMinor: 0n }) } as unknown as EarningsService;
    const data: AccountDataRepository = { exportFor: async (id) => ({ account: { id } }), purge: async (id) => void purged.push(id) };
    account = new AccountService(
      usersService,
      auth,
      fakeMedia(),
      earnings,
      new InMemoryAccountTokensRepository(),
      data,
      fakeHasher,
      fakeUow,
      mailer,
      testEnv,
      noLimits,
    );
  });

  const registered = async () => {
    const s = await auth.signup(signup, meta);
    await account.sendVerification(s.user);
    return s.user;
  };

  it('verifies an email with a one-time link', async () => {
    const user = await registered();
    expect(mailer.sent[0]!.to).toBe('ada@example.com');
    expect(mailer.sent[0]!.text).toContain('http://localhost:3000/verify-email?token=');
    const token = mailer.lastToken();
    expect((await account.verifyEmail(token)).emailVerifiedAt).toBeInstanceOf(Date);
    await expect(account.verifyEmail(token)).rejects.toBeInstanceOf(ValidationError);
    expect(users.rows.get(user.id)!.user.emailVerifiedAt).not.toBeNull();
  });

  it('only the newest verification link works', async () => {
    const user = await registered();
    const first = mailer.lastToken();
    await account.resendVerification({ id: user.id, role: 'reader' });
    await expect(account.verifyEmail(first)).rejects.toBeInstanceOf(ValidationError);
    await account.verifyEmail(mailer.lastToken());
  });

  it('expired links fail', async () => {
    await registered();
    await expect(account.verifyEmail(mailer.lastToken(), new Date(Date.now() + 49 * 3600_000))).rejects.toBeInstanceOf(ValidationError);
  });

  it('resets a password, signs out everywhere and never reveals unknown emails', async () => {
    const user = await registered();
    await account.forgotPassword('ghost@example.com', '1.1.1.1');
    expect(mailer.sent).toHaveLength(1);
    await account.forgotPassword('ada@example.com', '1.1.1.1');
    expect(mailer.sent).toHaveLength(2);
    expect(mailer.sent[1]!.text).toContain('/reset-password?token=');
    await account.resetPassword(mailer.lastToken(), 'brand-new-pass-2');
    expect(revocations.revoked.has(user.id)).toBe(true);
    await expect(auth.login({ email: signup.email, password: signup.password }, meta)).rejects.toBeInstanceOf(UnauthorizedError);
    await auth.login({ email: signup.email, password: 'brand-new-pass-2' }, meta);
    await expect(account.resetPassword(mailer.lastToken(), 'again-pass-333')).rejects.toBeInstanceOf(ValidationError);
  });

  it('changes a password only with the current one', async () => {
    const user = await registered();
    const me = { id: user.id, role: 'reader' as const };
    await expect(account.changePassword(me, 'wrong', 'another-pass-1', meta)).rejects.toBeInstanceOf(ValidationError);
    const s = await account.changePassword(me, signup.password, 'another-pass-1', meta);
    expect(s.accessToken).toBeTruthy();
    await auth.login({ email: signup.email, password: 'another-pass-1' }, meta);
  });

  it('switches on creator mode after the email is verified, with a new session', async () => {
    const user = await registered();
    const me = { id: user.id, role: 'reader' as const };
    await expect(account.becomeCreator(me, meta)).rejects.toBeInstanceOf(EmailNotVerifiedError);
    await account.verifyEmail(mailer.lastToken());
    const s = await account.becomeCreator(me, meta);
    expect(s.user.role).toBe('creator');
    await expect(account.becomeCreator({ id: user.id, role: 'creator' }, meta)).rejects.toBeInstanceOf(ConflictError);
  });

  it('edits the profile; usernames stay unique', async () => {
    const user = await registered();
    await auth.signup({ ...signup, email: 'bo@example.com', username: 'bo' }, meta);
    const me = { id: user.id, role: 'reader' as const };
    const u = await account.updateProfile(me, { bio: '  Writer  ', interests: ['Romance', 'romance', 'Horror'] });
    expect(u.profile).toMatchObject({ bio: 'Writer', interests: ['romance', 'horror'] });
    await expect(account.updateProfile(me, { username: 'bo' })).rejects.toBeInstanceOf(ConflictError);
    await expect(account.updateProfile(me, { avatarMediaId: '0193a1b2-0000-7000-8000-000000000999' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('deletes an account with the password, unless money is still owed', async () => {
    const user = await registered();
    await expect(account.deleteAccount({ id: user.id, role: 'reader' }, 'wrong')).rejects.toBeInstanceOf(UnauthorizedError);
    await users.updateAccess(user.id, { role: 'creator' });
    balance = 600_000n;
    await expect(account.deleteAccount({ id: user.id, role: 'creator' }, signup.password)).rejects.toBeInstanceOf(BalanceRemainingError);
    balance = 0n;
    await account.deleteAccount({ id: user.id, role: 'creator' }, signup.password);
    expect(purged).toEqual([user.id]);
    expect(revocations.revoked.has(user.id)).toBe(true);
    expect(users.rows.has(user.id)).toBe(false);
  });
});
