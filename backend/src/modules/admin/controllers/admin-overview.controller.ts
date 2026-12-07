import { Controller, Get, Query } from '@nestjs/common';
import { type AdminMetrics, type AuditLogList, AuditLogQuery } from '@pods/contracts';
import { Auth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { AdminMetricsService } from '../services/admin-metrics.service';
import { AuditService } from '../services/audit.service';
import { toAdminMetricsView, toAuditLogView } from '../views/admin.view';

@Controller('admin')
@Auth('admin')
export class AdminOverviewController {
  constructor(
    private readonly metrics: AdminMetricsService,
    private readonly audit: AuditService,
  ) {}

  @Get('metrics')
  async getMetrics(): Promise<AdminMetrics> {
    return toAdminMetricsView(await this.metrics.overview());
  }

  @Get('audit-log')
  async auditLog(@Query(new ZodPipe(AuditLogQuery)) query: AuditLogQuery): Promise<AuditLogList> {
    return toAuditLogView(await this.audit.list(query));
  }
}
