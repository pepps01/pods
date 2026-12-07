import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { moderationActions, reports } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { ModerationActionKind, NewReport, ReportGroup, ReportReason, ReportStatus, ReportTarget } from '../models/social.model';
import type { ReportsRepository } from './reports.repository';

@Injectable()
export class DrizzleReportsRepository implements ReportsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(input: NewReport, tx?: Tx) {
    await executor(this.db, tx).insert(reports).values(input).onConflictDoNothing();
  }

  async groups(status: ReportStatus, offset: number, limit: number, tx?: Tx): Promise<ReportGroup[]> {
    const res = await executor(this.db, tx).execute(sql`
      select target_type as "targetType", target_id as "targetId", count(*)::int as "reportCount",
             min(created_at) as "firstAt", max(created_at) as "lastAt",
             (select json_agg(json_build_object('reason', x.reason, 'count', x.n) order by x.n desc)
                from (select reason, count(*)::int n from ${reports} r2
                      where r2.target_type = r.target_type and r2.target_id = r.target_id and r2.status = ${status}
                      group by reason) x) as reasons,
             coalesce(array_agg(details order by created_at desc) filter (where details is not null and details <> ''), '{}') as details
      from ${reports} r
      where status = ${status}
      group by target_type, target_id
      order by count(*) desc, min(created_at) asc
      offset ${offset} limit ${limit}`);
    return (
      res.rows as {
        targetType: ReportTarget;
        targetId: string;
        reportCount: number;
        firstAt: string | Date;
        lastAt: string | Date;
        reasons: { reason: ReportReason; count: number }[] | null;
        details: string[];
      }[]
    ).map((r) => ({
      ...r,
      reasons: r.reasons ?? [],
      details: r.details.slice(0, 5),
      firstAt: new Date(r.firstAt),
      lastAt: new Date(r.lastAt),
    }));
  }

  async resolve(targetType: ReportTarget, targetId: string, status: 'actioned' | 'dismissed', adminId: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .update(reports)
      .set({ status, resolvedBy: adminId, resolvedAt: new Date() })
      .where(and(eq(reports.targetType, targetType), eq(reports.targetId, targetId), eq(reports.status, 'open')))
      .returning({ id: reports.id });
    return rows.length;
  }

  async recordAction(
    input: { adminId: string; targetType: ReportTarget; targetId: string; action: ModerationActionKind; reason: string },
    tx?: Tx,
  ) {
    await executor(this.db, tx).insert(moderationActions).values(input);
  }
}
