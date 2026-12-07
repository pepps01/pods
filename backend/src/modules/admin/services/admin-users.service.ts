import { Inject, Injectable } from '@nestjs/common';
import type { AdminUserListQuery, AdminUserPatch } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { ForbiddenError } from '../../../platform/http/app-error';
import { AuthService } from '../../auth/services/auth.service';
import type { User } from '../../users/models/user.model';
import { UsersService } from '../../users/services/users.service';
import { AuditService } from './audit.service';

const snapshot = (u: User) => ({ role: u.role, status: u.status });

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  list(query: AdminUserListQuery) {
    return this.users.list(query);
  }

  get(id: string) {
    return this.users.getById(id);
  }

  /**
   * Changes a user's role and/or status. Admins can't change their own account, so the
   * last admin can never lock everyone out. Any change signs the user out everywhere,
   * so the new role or suspension applies immediately.
   */
  async updateAccess(actor: Actor, id: string, patch: AdminUserPatch): Promise<User> {
    if (actor.id === id) throw new ForbiddenError('You cannot change your own role or status');

    return this.uow.run(async (tx) => {
      const before = await this.users.getById(id, tx);
      const change = {
        ...(patch.role && patch.role !== before.role ? { role: patch.role } : {}),
        ...(patch.status && patch.status !== before.status ? { status: patch.status } : {}),
      };
      if (!Object.keys(change).length) return before;

      const after = await this.users.updateAccess(id, change, tx);
      const action =
        change.status === 'suspended'
          ? 'user.suspend'
          : change.status === 'active'
            ? 'user.reactivate'
            : 'user.role_change';
      await this.audit.record(
        {
          adminId: actor.id,
          action,
          entity: 'user',
          entityId: id,
          reason: patch.reason,
          before: snapshot(before),
          after: snapshot(after),
        },
        tx,
      );
      await this.auth.revokeAllSessions(id, tx);
      return after;
    });
  }
}
