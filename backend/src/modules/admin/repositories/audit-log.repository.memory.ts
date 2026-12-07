import { uuidv7 } from 'uuidv7';
import type { AuditEntry, AuditFilter, NewAuditEntry } from '../models/audit.model';
import type { AuditLogRepository } from './audit-log.repository';

export class InMemoryAuditLogRepository implements AuditLogRepository {
  readonly entries: AuditEntry[] = [];

  async record(e: NewAuditEntry) {
    this.entries.push({
      id: uuidv7(),
      adminId: e.adminId,
      adminUsername: 'admin',
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      reason: e.reason ?? null,
      before: e.before ?? null,
      after: e.after ?? null,
      createdAt: new Date(),
    });
  }

  async list(f: AuditFilter) {
    const items = this.entries.filter((e) => !f.entity || e.entity === f.entity).reverse();
    return { items: items.slice(0, f.limit), nextCursor: null };
  }
}
