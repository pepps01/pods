import { Injectable } from '@nestjs/common';
import { CategoriesService } from '../../categories/services/categories.service';
import { HealthService } from '../../health/services/health.service';
import { UsersService } from '../../users/services/users.service';

@Injectable()
export class AdminMetricsService {
  constructor(
    private readonly users: UsersService,
    private readonly categories: CategoriesService,
    private readonly health: HealthService,
  ) {}

  async overview() {
    const [users, categories, health] = await Promise.all([
      this.users.counts(),
      this.categories.list(),
      this.health.check(),
    ]);
    return { users, categories: categories.length, health };
  }
}
