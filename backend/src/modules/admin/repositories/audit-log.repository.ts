import type { Tx } from '../../../platform/db/tx';
import type { AuditEntry, AuditFilter, NewAuditEntry } from '../models/audit.model';

export const AUDIT_LOG_REPOSITORY = Symbol('AuditLogRepository');

/** Append-only: there is deliberately no update or delete. */
export interface AuditLogRepository {
  record(entry: NewAuditEntry, tx?: Tx): Promise<void>;
  list(filter: AuditFilter, tx?: Tx): Promise<{ items: AuditEntry[]; nextCursor: string | null }>;
}
