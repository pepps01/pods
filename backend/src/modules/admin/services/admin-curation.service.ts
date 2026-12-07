import { Inject, Injectable } from '@nestjs/common';
import type { CollectionUpdate, FeaturedKind } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { CurationService } from '../../discovery/services/curation.service';
import { AuditService } from './audit.service';

/** Featured items and collections, each change audited in the same transaction. */
@Injectable()
export class AdminCurationService {
  constructor(
    private readonly curation: CurationService,
    private readonly audit: AuditService,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
  ) {}

  listFeatured() {
    return this.curation.listFeatured();
  }

  async createFeatured(
    actor: Actor,
    input: { kind: FeaturedKind; ref: string; startsAt?: string; endsAt?: string | null; sortOrder: number },
  ) {
    const id = await this.uow.run(async (tx) => {
      const { refId, label } = await this.curation.resolveRef(input.kind, input.ref, tx);
      const item = await this.curation.createFeatured(
        {
          kind: input.kind,
          refId,
          startsAt: input.startsAt ? new Date(input.startsAt) : new Date(),
          endsAt: input.endsAt ? new Date(input.endsAt) : null,
          sortOrder: input.sortOrder,
          createdBy: actor.id,
        },
        tx,
      );
      await this.audit.record(
        { adminId: actor.id, action: 'featured.create', entity: 'featured_item', entityId: item.id, after: { ...item, label } },
        tx,
      );
      return item.id;
    });
    return (await this.curation.listFeatured()).find((r) => r.item.id === id)!;
  }

  deleteFeatured(actor: Actor, id: string) {
    return this.uow.run(async (tx) => {
      const before = await this.curation.deleteFeatured(id, tx);
      await this.audit.record({ adminId: actor.id, action: 'featured.delete', entity: 'featured_item', entityId: id, before }, tx);
    });
  }

  listCollections() {
    return this.curation.listCollections();
  }

  createCollection(actor: Actor, input: { title: string; description: string }) {
    return this.uow.run(async (tx) => {
      const created = await this.curation.createCollection(input, tx);
      await this.audit.record(
        { adminId: actor.id, action: 'collection.create', entity: 'collection', entityId: created.collection.id, after: created.collection },
        tx,
      );
      return created;
    });
  }

  updateCollection(actor: Actor, id: string, patch: CollectionUpdate) {
    return this.uow.run(async (tx) => {
      const before = await this.curation.getCollection(id, tx);
      const after = await this.curation.updateCollection(id, patch, tx);
      await this.audit.record(
        { adminId: actor.id, action: 'collection.update', entity: 'collection', entityId: id, before: before.collection, after: after.collection },
        tx,
      );
      return after;
    });
  }

  deleteCollection(actor: Actor, id: string) {
    return this.uow.run(async (tx) => {
      const before = await this.curation.deleteCollection(id, tx);
      await this.audit.record({ adminId: actor.id, action: 'collection.delete', entity: 'collection', entityId: id, before }, tx);
    });
  }
}
