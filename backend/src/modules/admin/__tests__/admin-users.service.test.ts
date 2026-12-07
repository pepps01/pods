import { beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError, UnauthorizedError } from '../../../platform/http/app-error';
import { InMemoryRefreshTokensRepository } from '../../auth/repositories/refresh-tokens.repository.memory';
import { AuthService } from '../../auth/services/auth.service';
import { InMemoryUsersRepository } from '../../users/repositories/users.repository.memory';
import { UsersService } from '../../users/services/users.service';
import {
  actor,
  asRevocations,
  FakeRevocations,
  fakeHasher,
  fakeUow,
  meta,
  noLimits,
  tokenService,
} from '../../__tests__/fakes';
import { InMemoryAuditLogRepository } from '../repositories/audit-log.repository.memory';
import { AdminUsersService } from '../services/admin-users.service';
import { AuditService } from '../services/audit.service';

describe('AdminUsersService', () => {
  let audit: InMemoryAuditLogRepository;
  let revocations: FakeRevocations;
  let auth: AuthService;
  let admin: AdminUsersService;
  let adminId: string;

  beforeEach(async () => {
    const users = new UsersService(new InMemoryUsersRepository());
    audit = new InMemoryAuditLogRepository();
    revocations = new FakeRevocations();
    auth = new AuthService(
      users,
      new InMemoryRefreshTokensRepository(),
      fakeHasher,
      fakeUow,
      tokenService(),
      asRevocations(revocations),
      noLimits,
    );
    admin = new AdminUsersService(users, auth, new AuditService(audit), fakeUow);
    const root = await users.register({
      email: 'root@pods.ng',
      passwordHash: 'x',
      username: 'root',
      displayName: 'Root',
      role: 'admin',
    });
    adminId = root.id;
  });

  const newReader = () =>
    auth.signup({ email: 'reader@pods.ng', password: 'reader-pass-1', displayName: 'R', username: 'reader' }, meta);

  it('suspends a user, audits it, and signs them out everywhere', async () => {
    const session = await newReader();
    const updated = await admin.updateAccess(actor(adminId), session.user.id, { status: 'suspended', reason: 'spam' });

    expect(updated.status).toBe('suspended');
    expect(audit.entries).toHaveLength(1);
    expect(audit.entries[0]).toMatchObject({
      action: 'user.suspend',
      reason: 'spam',
      before: { status: 'active' },
      after: { status: 'suspended' },
    });
    expect(revocations.revoked.has(session.user.id)).toBe(true);
    await expect(auth.refresh(session.refreshToken, meta)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('records role changes', async () => {
    const { user } = await newReader();
    await admin.updateAccess(actor(adminId), user.id, { role: 'creator', reason: 'verified writer' });
    expect(audit.entries[0]).toMatchObject({ action: 'user.role_change', after: { role: 'creator' } });
  });

  it('does not let an admin change their own account', async () => {
    await expect(admin.updateAccess(actor(adminId), adminId, { role: 'reader', reason: 'oops' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(audit.entries).toHaveLength(0);
  });

  it('writes nothing when the change is a no-op', async () => {
    const { user } = await newReader();
    await admin.updateAccess(actor(adminId), user.id, { role: 'reader', reason: 'no change' });
    expect(audit.entries).toHaveLength(0);
  });
});
