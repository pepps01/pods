import { Inject, Injectable } from '@nestjs/common';
import type { CategoryCreate, CategoryUpdate } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { CategoriesService } from '../../categories/services/categories.service';
import { AuditService } from './audit.service';

@Injectable()
export class AdminCategoriesService {
  constructor(
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  list() {
    return this.categories.list();
  }

  create(actor: Actor, input: CategoryCreate) {
    return this.uow.run(async (tx) => {
      const created = await this.categories.create(input, tx);
      await this.audit.record(
        { adminId: actor.id, action: 'category.create', entity: 'category', entityId: created.id, after: created },
        tx,
      );
      return created;
    });
  }

  update(actor: Actor, id: string, patch: CategoryUpdate) {
    return this.uow.run(async (tx) => {
      const before = await this.categories.getById(id, tx);
      const after = await this.categories.update(id, patch, tx);
      await this.audit.record(
        { adminId: actor.id, action: 'category.update', entity: 'category', entityId: id, before, after },
        tx,
      );
      return after;
    });
  }

  delete(actor: Actor, id: string) {
    return this.uow.run(async (tx) => {
      const before = await this.categories.delete(id, tx);
      await this.audit.record(
        { adminId: actor.id, action: 'category.delete', entity: 'category', entityId: id, before },
        tx,
      );
    });
  }
}
