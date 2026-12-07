import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, lt, type SQL } from 'drizzle-orm';
import { adminAuditLog, userProfiles } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { AuditEntry, AuditFilter, NewAuditEntry } from '../models/audit.model';
import type { AuditLogRepository } from './audit-log.repository';

@Injectable()
export class DrizzleAuditLogRepository implements AuditLogRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async record(e: NewAuditEntry, tx?: Tx): Promise<void> {
    await executor(this.db, tx)
      .insert(adminAuditLog)
      .values({
        adminId: e.adminId,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId,
        reason: e.reason ?? null,
        before: e.before ?? null,
        after: e.after ?? null,
      });
  }

  async list(f: AuditFilter, tx?: Tx) {
    const conds: SQL[] = [];
    if (f.entity) conds.push(eq(adminAuditLog.entity, f.entity));
    if (f.cursor) conds.push(lt(adminAuditLog.id, f.cursor));
    const rows = await executor(this.db, tx)
      .select({ a: adminAuditLog, username: userProfiles.username })
      .from(adminAuditLog)
      .innerJoin(userProfiles, eq(userProfiles.userId, adminAuditLog.adminId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(adminAuditLog.id))
      .limit(f.limit + 1);
    const items: AuditEntry[] = rows.slice(0, f.limit).map(({ a, username }) => ({
      id: a.id,
      adminId: a.adminId,
      adminUsername: username,
      action: a.action,
      entity: a.entity,
      entityId: a.entityId,
      reason: a.reason,
      before: a.before,
      after: a.after,
      createdAt: a.createdAt,
    }));
    return { items, nextCursor: rows.length > f.limit ? items[items.length - 1]!.id : null };
  }
}
