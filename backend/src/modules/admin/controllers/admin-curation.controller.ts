import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  CollectionCreate,
  CollectionUpdate,
  FeaturedCreate,
  type AdminCollection,
  type AdminCollectionList,
  type AdminFeaturedItem,
  type AdminFeaturedList,
} from '@pods/contracts';
import type { z } from 'zod';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { AdminCurationService } from '../services/admin-curation.service';
import {
  toAdminCollectionListView,
  toAdminCollectionView,
  toAdminFeaturedListView,
  toAdminFeaturedView,
} from '../../discovery/views/discovery.view';

@Controller('admin/featured')
@Auth('admin')
export class AdminFeaturedController {
  constructor(private readonly service: AdminCurationService) {}

  @Get()
  async list(): Promise<AdminFeaturedList> {
    return toAdminFeaturedListView(await this.service.listFeatured());
  }

  @Post()
  async create(
    @Body(new ZodPipe(FeaturedCreate)) body: z.output<typeof FeaturedCreate>,
    @CurrentActor() actor: Actor,
  ): Promise<AdminFeaturedItem> {
    return toAdminFeaturedView(await this.service.createFeatured(actor, body));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<void> {
    await this.service.deleteFeatured(actor, id);
  }
}

@Controller('admin/collections')
@Auth('admin')
export class AdminCollectionsController {
  constructor(private readonly service: AdminCurationService) {}

  @Get()
  async list(): Promise<AdminCollectionList> {
    return toAdminCollectionListView(await this.service.listCollections());
  }

  @Post()
  async create(
    @Body(new ZodPipe(CollectionCreate)) body: z.output<typeof CollectionCreate>,
    @CurrentActor() actor: Actor,
  ): Promise<AdminCollection> {
    return toAdminCollectionView(await this.service.createCollection(actor, body));
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CollectionUpdate)) body: CollectionUpdate,
    @CurrentActor() actor: Actor,
  ): Promise<AdminCollection> {
    return toAdminCollectionView(await this.service.updateCollection(actor, id, body));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<void> {
    await this.service.deleteCollection(actor, id);
  }
}
