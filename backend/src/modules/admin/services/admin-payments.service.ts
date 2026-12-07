import { Inject, Injectable } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import type { PaymentKind, PaymentStatus, WithdrawalStatus } from '../../payments/models/payment.model';
import { EARNINGS_REPOSITORY, type EarningsRepository } from '../../payments/repositories/earnings.repository';
import { PAYOUTS_REPOSITORY, type PayoutsRepository } from '../../payments/repositories/payouts.repository';
import { ReconciliationService } from '../../payments/services/reconciliation.service';
import { RefundsService } from '../../payments/services/refunds.service';
import { WithdrawalsService } from '../../payments/services/withdrawals.service';
import { AuditService } from './audit.service';

const DAY_MS = 86_400_000;

/** Admin view of money: payments, withdrawals (with retry) and reconciliation. Changes are audited. */
@Injectable()
export class AdminPaymentsService {
  constructor(
    @Inject(EARNINGS_REPOSITORY) private readonly earnings: EarningsRepository,
    @Inject(PAYOUTS_REPOSITORY) private readonly payouts: PayoutsRepository,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly withdrawals: WithdrawalsService,
    private readonly reconciliation: ReconciliationService,
    private readonly audit: AuditService,
    private readonly refunds: RefundsService,
  ) {}

  async refundPayment(actor: Actor, id: string, reason: string) {
    const result = await this.refunds.refund(id, reason);
    await this.uow.run((tx) =>
      this.audit.record(
        {
          adminId: actor.id,
          action: 'payment.refund',
          entity: 'payment',
          entityId: id,
          before: { status: 'succeeded' },
          after: { status: 'refunded', creatorShareMinor: result.creatorShareMinor.toString(), providerStatus: result.providerStatus },
          reason,
        },
        tx,
      ),
    );
    return result;
  }

  async overview(now = new Date()) {
    const [revenue, liability, counts] = await Promise.all([
      this.earnings.revenueSince(new Date(now.getTime() - 30 * DAY_MS)),
      this.earnings.creatorLiability(),
      this.payouts.countByStatus(),
    ]);
    return { ...revenue, liability, waiting: counts.requested + counts.processing, failed: counts.failed };
  }

  async payments(f: { status?: PaymentStatus; kind?: PaymentKind; q?: string }, cursor: string | undefined, limit: number) {
    const rows = await this.earnings.adminPayments({ status: f.status, kind: f.kind, reference: f.q || undefined }, decodeKeyset(cursor), limit + 1);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > limit && last ? encodeKeyset(last.createdAt, last.id) : null };
  }

  listWithdrawals(status: WithdrawalStatus | undefined, cursor: string | undefined, limit: number) {
    return this.withdrawals.listAll(status, cursor, limit);
  }

  canRetry = (w: Parameters<WithdrawalsService['canRetry']>[0]) => this.withdrawals.canRetry(w);

  async retryWithdrawal(actor: Actor, id: string) {
    const before = await this.payouts.findWithdrawal(id);
    const after = await this.withdrawals.retry(id);
    await this.uow.run((tx) =>
      this.audit.record(
        {
          adminId: actor.id,
          action: 'withdrawal.retry',
          entity: 'withdrawal',
          entityId: id,
          before: before && { status: before.status, attempts: before.attempts },
          after: { status: after.status, attempts: after.attempts },
        },
        tx,
      ),
    );
    return after;
  }

  latestReconciliation() {
    return this.reconciliation.latest();
  }

  async runReconciliation(actor: Actor) {
    const run = await this.reconciliation.run();
    await this.uow.run((tx) =>
      this.audit.record(
        { adminId: actor.id, action: 'reconciliation.run', entity: 'reconciliation', entityId: run.id, after: { ok: run.ok, drifts: run.drifts.length } },
        tx,
      ),
    );
    return run;
  }
}
