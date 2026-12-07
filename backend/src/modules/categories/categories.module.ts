import { Module } from '@nestjs/common';
import { CategoriesController } from './controllers/categories.controller';
import { CATEGORIES_REPOSITORY } from './repositories/categories.repository';
import { DrizzleCategoriesRepository } from './repositories/categories.repository.drizzle';
import { CategoriesService } from './services/categories.service';

@Module({
  controllers: [CategoriesController],
  providers: [
    CategoriesService,
    { provide: CATEGORIES_REPOSITORY, useClass: DrizzleCategoriesRepository },
  ],
  exports: [CategoriesService],
})
export class CategoriesModule {}
