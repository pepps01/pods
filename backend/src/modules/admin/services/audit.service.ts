import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../../platform/db/tx';
import type { AuditFilter, NewAuditEntry } from '../models/audit.model';
import { AUDIT_LOG_REPOSITORY, type AuditLogRepository } from '../repositories/audit-log.repository';

/** Every admin change is recorded inside the same transaction as the change itself. */
@Injectable()
export class AuditService {
  constructor(@Inject(AUDIT_LOG_REPOSITORY) private readonly log: AuditLogRepository) {}

  record(entry: NewAuditEntry, tx: Tx) {
    return this.log.record(entry, tx);
  }

  list(filter: AuditFilter) {
    return this.log.list(filter);
  }
}
