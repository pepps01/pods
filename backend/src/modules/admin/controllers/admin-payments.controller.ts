import { Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  AdminPaymentQuery,
  AdminWithdrawalQuery,
  type AdminPaymentList,
  type AdminWithdrawalList,
  type PaymentsOverview,
  type ReconciliationLatest,
  type ReconciliationReport,
  type Withdrawal,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import {
  toAdminPaymentListView,
  toAdminWithdrawalListView,
  toPaymentsOverviewView,
  toReconciliationLatestView,
  toReconciliationView,
  toWithdrawalView,
} from '../../payments/views/earnings.view';
import { AdminPaymentsService } from '../services/admin-payments.service';

@Controller('admin')
@Auth('admin')
export class AdminPaymentsController {
  constructor(private readonly admin: AdminPaymentsService) {}

  @Get('payments/overview')
  async overview(): Promise<PaymentsOverview> {
    return toPaymentsOverviewView(await this.admin.overview());
  }

  @Get('payments')
  async payments(@Query(new ZodPipe(AdminPaymentQuery)) q: AdminPaymentQuery): Promise<AdminPaymentList> {
    return toAdminPaymentListView(await this.admin.payments(q, q.cursor, q.limit));
  }

  @Get('withdrawals')
  async withdrawals(@Query(new ZodPipe(AdminWithdrawalQuery)) q: AdminWithdrawalQuery): Promise<AdminWithdrawalList> {
    return toAdminWithdrawalListView(await this.admin.listWithdrawals(q.status, q.cursor, q.limit), this.admin.canRetry);
  }

  @Post('withdrawals/:id/retry')
  async retry(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<Withdrawal> {
    return toWithdrawalView(await this.admin.retryWithdrawal(actor, id));
  }

  @Get('reconciliation')
  async reconciliation(): Promise<ReconciliationLatest> {
    return toReconciliationLatestView(await this.admin.latestReconciliation());
  }

  @Post('reconciliation')
  async runReconciliation(@CurrentActor() actor: Actor): Promise<ReconciliationReport> {
    return toReconciliationView(await this.admin.runReconciliation(actor));
  }
}
