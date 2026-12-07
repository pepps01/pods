import type { Tx } from '../../../platform/db/tx';
import type { ModerationActionKind, NewReport, ReportGroup, ReportStatus, ReportTarget } from '../models/social.model';

export const REPORTS_REPOSITORY = Symbol('ReportsRepository');

export interface ReportsRepository {
  /** Keeps the reporter's existing open report on the same thing instead of adding another. */
  create(input: NewReport, tx?: Tx): Promise<void>;
  /** Grouped by target, most reports first, then oldest first. */
  groups(status: ReportStatus, offset: number, limit: number, tx?: Tx): Promise<ReportGroup[]>;
  /** Closes the open reports on a target. Returns how many. */
  resolve(targetType: ReportTarget, targetId: string, status: 'actioned' | 'dismissed', adminId: string, tx?: Tx): Promise<number>;
  recordAction(
    input: { adminId: string; targetType: ReportTarget; targetId: string; action: ModerationActionKind; reason: string },
    tx?: Tx,
  ): Promise<void>;
}
