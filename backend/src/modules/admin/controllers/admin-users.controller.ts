import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import {
  type AdminUser,
  type AdminUserList,
  AdminUserListQuery,
  AdminUserPatch,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { toAdminUserView } from '../../users/views/user.view';
import { AdminUsersService } from '../services/admin-users.service';
import { toAdminUserListView } from '../views/admin.view';

@Controller('admin/users')
@Auth('admin')
export class AdminUsersController {
  constructor(private readonly service: AdminUsersService) {}

  @Get()
  async list(@Query(new ZodPipe(AdminUserListQuery)) query: AdminUserListQuery): Promise<AdminUserList> {
    return toAdminUserListView(await this.service.list(query));
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminUser> {
    return toAdminUserView(await this.service.get(id));
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(AdminUserPatch)) body: AdminUserPatch,
    @CurrentActor() actor: Actor,
  ): Promise<AdminUser> {
    return toAdminUserView(await this.service.updateAccess(actor, id, body));
  }
}
