import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, ForbiddenError, UnauthorizedError } from '../../../platform/http/app-error';
import { InMemoryUsersRepository } from '../../users/repositories/users.repository.memory';
import { UsersService } from '../../users/services/users.service';
import {
  asRevocations,
  FakeRevocations,
  fakeHasher,
  fakeUow,
  meta,
  noLimits,
  tokenService,
} from '../../__tests__/fakes';
import { InMemoryRefreshTokensRepository } from '../repositories/refresh-tokens.repository.memory';
import { AuthService } from '../services/auth.service';

const signup = { email: 'ada@example.com', password: 'correct-horse-1', displayName: 'Ada', username: 'Ada_O' };

describe('AuthService', () => {
  let users: InMemoryUsersRepository;
  let tokens: InMemoryRefreshTokensRepository;
  let auth: AuthService;

  beforeEach(() => {
    users = new InMemoryUsersRepository();
    tokens = new InMemoryRefreshTokensRepository();
    auth = new AuthService(
      new UsersService(users),
      tokens,
      fakeHasher,
      fakeUow,
      tokenService(),
      asRevocations(new FakeRevocations()),
      noLimits,
    );
  });

  it('signs up a reader with a lower-cased username and starts a session', async () => {
    const s = await auth.signup(signup, meta);
    expect(s.user).toMatchObject({ email: 'ada@example.com', role: 'reader', profile: { username: 'ada_o' } });
    expect(s.accessToken).toBeTruthy();
    expect(tokens.rows).toHaveLength(1);
    expect(tokens.rows[0]!.tokenHash).not.toBe(s.refreshToken); // only the hash is stored
  });

  it('rejects a duplicate email', async () => {
    await auth.signup(signup, meta);
    await expect(auth.signup({ ...signup, username: 'other' }, meta)).rejects.toBeInstanceOf(ConflictError);
  });

  it('logs in with the right password only', async () => {
    await auth.signup(signup, meta);
    await expect(auth.login({ email: signup.email, password: 'nope' }, meta)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    await expect(auth.login({ email: 'ghost@example.com', password: 'x' }, meta)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
    const s = await auth.login({ email: signup.email, password: signup.password }, meta);
    expect(s.user.email).toBe('ada@example.com');
  });

  it('refuses sign-in for a suspended account', async () => {
    const { user } = await auth.signup(signup, meta);
    await users.updateAccess(user.id, { status: 'suspended' });
    await expect(auth.login({ email: signup.email, password: signup.password }, meta)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it('rotates refresh tokens, and replaying an old one revokes the whole family', async () => {
    const first = await auth.signup(signup, meta);
    const second = await auth.refresh(first.refreshToken, meta);
    expect(second.refreshToken).not.toBe(first.refreshToken);

    // Replay of the rotated token: rejected, and the newer token dies with it.
    await expect(auth.refresh(first.refreshToken, meta)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(auth.refresh(second.refreshToken, meta)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('logout revokes the session', async () => {
    const s = await auth.signup(signup, meta);
    await auth.logout(s.refreshToken);
    await expect(auth.refresh(s.refreshToken, meta)).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
