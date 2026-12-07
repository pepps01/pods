import { Controller, Get, Param } from '@nestjs/common';
import type { CategoryListResponse, CategoryResponse } from '@pods/contracts';
import { CategoriesService } from '../services/categories.service';
import { toCategoryListView, toCategoryView } from '../views/category.view';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly service: CategoriesService) {}

  @Get()
  async list(): Promise<CategoryListResponse> {
    return toCategoryListView(await this.service.list());
  }

  @Get(':slug')
  async get(@Param('slug') slug: string): Promise<CategoryResponse> {
    return toCategoryView(await this.service.getBySlug(slug));
  }
}
