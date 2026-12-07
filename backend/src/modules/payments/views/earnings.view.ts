import {
  AdminPaymentList,
  AdminWithdrawalList,
  BankList,
  EarningsSummary,
  EarningsTransactionList,
  PaymentsOverview,
  PayoutAccountResponse,
  ReconciliationLatest,
  ReconciliationReport,
  ResolvedAccount,
  StoryEarningsList,
  Withdrawal as WithdrawalDto,
  WithdrawalList,
} from '@pods/contracts';
import type {
  AdminPaymentRow,
  PayoutAccount,
  Person,
  ReconciliationRun,
  StatementLine,
  StoryEarningsRow,
  Withdrawal,
} from '../models/payment.model';
import type { EarningsSummaryModel } from '../services/earnings.service';

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const toEarningsSummaryView = (m: EarningsSummaryModel): EarningsSummary =>
  EarningsSummary.parse({
    currency: m.currency,
    availableMinor: m.availableMinor.toString(),
    pendingMinor: m.pendingMinor.toString(),
    inTransitMinor: m.inTransitMinor.toString(),
    lifetimeMinor: m.lifetimeMinor.toString(),
    withdrawnMinor: m.withdrawnMinor.toString(),
    nextRelease: m.nextRelease && { amountMinor: m.nextRelease.amountMinor.toString(), at: m.nextRelease.at.toISOString() },
    minWithdrawalMinor: m.minWithdrawalMinor.toString(),
    platformFeeBps: m.platformFeeBps,
    pendingDays: m.pendingDays,
  });

export const toStoryEarningsView = (rows: StoryEarningsRow[]): StoryEarningsList =>
  StoryEarningsList.parse({ items: rows.map((r) => ({ ...r, earnedMinor: r.earnedMinor.toString() })) });

export const toStatementView = (page: { items: StatementLine[]; nextCursor: string | null }): EarningsTransactionList =>
  EarningsTransactionList.parse({
    items: page.items.map((l) => ({
      ...l,
      amountMinor: l.amountMinor.toString(),
      pendingUntil: iso(l.pendingUntil),
      createdAt: l.createdAt.toISOString(),
    })),
    nextCursor: page.nextCursor,
  });

export const toBanksView = (items: { code: string; name: string }[]): BankList => BankList.parse({ items });
export const toResolvedView = (r: { accountName: string; bankName: string }): ResolvedAccount => ResolvedAccount.parse(r);

export const toPayoutAccountView = (a: PayoutAccount | null): PayoutAccountResponse =>
  PayoutAccountResponse.parse({
    account: a && {
      id: a.id,
      bankCode: a.bankCode,
      bankName: a.bankName,
      accountLast4: a.accountLast4,
      accountName: a.accountName,
      verifiedAt: a.verifiedAt.toISOString(),
    },
  });

const withdrawalFields = (w: Withdrawal) => ({
  id: w.id,
  amountMinor: w.amountMinor.toString(),
  currency: w.currency,
  status: w.status,
  account: { bankName: w.bankName, accountLast4: w.accountLast4, accountName: w.accountName },
  // Retries in progress are not a failure the creator needs to read about.
  failureReason: w.status === 'failed' ? w.failureReason : null,
  createdAt: w.createdAt.toISOString(),
  paidAt: iso(w.paidAt),
});

export const toWithdrawalView = (w: Withdrawal) => WithdrawalDto.parse(withdrawalFields(w));
export const toWithdrawalListView = (page: { items: Withdrawal[]; nextCursor: string | null }): WithdrawalList =>
  WithdrawalList.parse({ items: page.items.map(withdrawalFields), nextCursor: page.nextCursor });

export const toAdminWithdrawalListView = (
  page: { items: (Withdrawal & { creator: Person })[]; nextCursor: string | null },
  canRetry: (w: Withdrawal) => boolean,
): AdminWithdrawalList =>
  AdminWithdrawalList.parse({
    items: page.items.map((w) => ({
      ...withdrawalFields(w),
      failureReason: w.failureReason,
      creator: w.creator,
      providerRef: w.providerRef,
      attempts: w.attempts,
      canRetry: canRetry(w),
    })),
    nextCursor: page.nextCursor,
  });

export const toAdminPaymentListView = (page: { items: AdminPaymentRow[]; nextCursor: string | null }): AdminPaymentList =>
  AdminPaymentList.parse({
    items: page.items.map((p) => ({
      id: p.id,
      reference: p.reference,
      provider: p.provider,
      kind: p.kind,
      status: p.status,
      amountMinor: p.amountMinor.toString(),
      providerFeeMinor: p.providerFeeMinor?.toString() ?? null,
      currency: p.currency,
      payer: p.payer,
      creator: p.creator,
      story: p.story,
      createdAt: p.createdAt.toISOString(),
      paidAt: iso(p.paidAt),
    })),
    nextCursor: page.nextCursor,
  });

export const toReconciliationView = (r: ReconciliationRun): ReconciliationReport =>
  ReconciliationReport.parse({ ...r, ranAt: r.ranAt.toISOString() });
export const toReconciliationLatestView = (r: ReconciliationRun | null): ReconciliationLatest =>
  ReconciliationLatest.parse({ report: r && toReconciliationView(r) });

export const toPaymentsOverviewView = (o: {
  grossMinor: bigint;
  platformMinor: bigint;
  count: number;
  liability: bigint;
  waiting: number;
  failed: number;
}): PaymentsOverview =>
  PaymentsOverview.parse({
    currency: 'NGN',
    grossMinor: o.grossMinor.toString(),
    platformMinor: o.platformMinor.toString(),
    paymentsCount: o.count,
    creatorLiabilityMinor: o.liability.toString(),
    withdrawalsWaiting: o.waiting,
    withdrawalsFailed: o.failed,
  });
