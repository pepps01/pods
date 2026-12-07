import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  type AdminCategory,
  type AdminCategoryList,
  CategoryCreate,
  CategoryUpdate,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { AdminCategoriesService } from '../services/admin-categories.service';
import { toAdminCategoryListView, toAdminCategoryView } from '../views/admin.view';

@Controller('admin/categories')
@Auth('admin')
export class AdminCategoriesController {
  constructor(private readonly service: AdminCategoriesService) {}

  @Get()
  async list(): Promise<AdminCategoryList> {
    return toAdminCategoryListView(await this.service.list());
  }

  @Post()
  async create(
    @Body(new ZodPipe(CategoryCreate)) body: CategoryCreate,
    @CurrentActor() actor: Actor,
  ): Promise<AdminCategory> {
    return toAdminCategoryView(await this.service.create(actor, body));
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CategoryUpdate)) body: CategoryUpdate,
    @CurrentActor() actor: Actor,
  ): Promise<AdminCategory> {
    return toAdminCategoryView(await this.service.update(actor, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<void> {
    await this.service.delete(actor, id);
  }
}
