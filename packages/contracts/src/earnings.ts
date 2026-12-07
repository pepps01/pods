import { z } from 'zod';
import { formatMoney, MinorAmount, PaymentKind, PaymentStatus } from './payments.js';

// Creator earnings, payout accounts and withdrawals (M7). Money is minor units as strings.

/** ₦5,000: the smallest withdrawal (business decision, 2026-12-07). */
export const MIN_WITHDRAWAL_MINOR = 500_000n;
/** ₦5,000,000 per withdrawal. */
export const MAX_WITHDRAWAL_MINOR = 500_000_000n;

const Person = z.object({ id: z.uuid(), username: z.string(), displayName: z.string() });
const StoryRef = z.object({ id: z.uuid(), slug: z.string().nullable(), title: z.string() });

// ── Banks and payout accounts ───────────────────────────────────────────
export const Bank = z.object({ code: z.string(), name: z.string() });
export type Bank = z.infer<typeof Bank>;
export const BankList = z.object({ items: z.array(Bank) });
export type BankList = z.infer<typeof BankList>;

/** Nigerian NUBAN account numbers are 10 digits. */
export const AccountNumber = z.string().regex(/^\d{10}$/, 'Enter the 10-digit account number');

/** Look up the name on an account before saving it. Saving looks it up again. */
export const PayoutAccountInput = z.object({ bankCode: z.string().min(1).max(20), accountNumber: AccountNumber });
export type PayoutAccountInput = z.infer<typeof PayoutAccountInput>;

export const ResolvedAccount = z.object({ accountName: z.string(), bankName: z.string() });
export type ResolvedAccount = z.infer<typeof ResolvedAccount>;

export const PayoutAccount = z.object({
  id: z.uuid(),
  bankCode: z.string(),
  bankName: z.string(),
  accountLast4: z.string(),
  accountName: z.string(),
  verifiedAt: z.iso.datetime(),
});
export type PayoutAccount = z.infer<typeof PayoutAccount>;
export const PayoutAccountResponse = z.object({ account: PayoutAccount.nullable() });
export type PayoutAccountResponse = z.infer<typeof PayoutAccountResponse>;

// ── Earnings ────────────────────────────────────────────────────────────
export const EarningsSummary = z.object({
  currency: z.string().length(3),
  /** Can be withdrawn now. */
  availableMinor: MinorAmount,
  /** Earned, still inside the pending period. */
  pendingMinor: MinorAmount,
  /** Withdrawals on their way to the bank. */
  inTransitMinor: MinorAmount,
  /** Everything ever earned (after fees). */
  lifetimeMinor: MinorAmount,
  /** Everything paid out to the bank. */
  withdrawnMinor: MinorAmount,
  /** The next pending amount to clear, if any. */
  nextRelease: z.object({ amountMinor: MinorAmount, at: z.iso.datetime() }).nullable(),
  minWithdrawalMinor: MinorAmount,
  platformFeeBps: z.number().int(),
  pendingDays: z.number().int(),
});
export type EarningsSummary = z.infer<typeof EarningsSummary>;

export const StoryEarnings = z.object({
  story: StoryRef.extend({ coverColor: z.string() }),
  sales: z.number().int(),
  tips: z.number().int(),
  /** The creator's share, after the platform and provider fees. */
  earnedMinor: MinorAmount,
});
export type StoryEarnings = z.infer<typeof StoryEarnings>;
export const StoryEarningsList = z.object({ items: z.array(StoryEarnings) });
export type StoryEarningsList = z.infer<typeof StoryEarningsList>;

export const TransactionType = z.enum(['sale', 'tip', 'withdrawal', 'withdrawal_returned', 'refund']);
export type TransactionType = z.infer<typeof TransactionType>;

export const WithdrawalStatus = z.enum(['requested', 'processing', 'paid', 'failed']);
export type WithdrawalStatus = z.infer<typeof WithdrawalStatus>;

/** One line of the creator's statement. */
export const EarningsTransaction = z.object({
  id: z.uuid(),
  type: TransactionType,
  /** Positive; `direction` says which way it moved. */
  amountMinor: MinorAmount,
  direction: z.enum(['in', 'out']),
  currency: z.string().length(3),
  story: StoryRef.nullable(),
  /** The tipper or buyer, for sales and tips. */
  from: z.string().nullable(),
  /** Pending earnings: when they become available. Null once available, or for withdrawals. */
  pendingUntil: z.iso.datetime().nullable(),
  withdrawalStatus: WithdrawalStatus.nullable(),
  createdAt: z.iso.datetime(),
});
export type EarningsTransaction = z.infer<typeof EarningsTransaction>;
export const EarningsTransactionList = z.object({ items: z.array(EarningsTransaction), nextCursor: z.string().nullable() });
export type EarningsTransactionList = z.infer<typeof EarningsTransactionList>;

// ── Withdrawals ─────────────────────────────────────────────────────────
export const WithdrawalCreate = z.object({
  amountMinor: MinorAmount.refine((v) => BigInt(v) >= MIN_WITHDRAWAL_MINOR && BigInt(v) <= MAX_WITHDRAWAL_MINOR, {
    message: `Withdrawals must be between ${formatMoney(MIN_WITHDRAWAL_MINOR.toString())} and ${formatMoney(MAX_WITHDRAWAL_MINOR.toString())}`,
  }),
});
export type WithdrawalCreate = z.infer<typeof WithdrawalCreate>;

export const Withdrawal = z.object({
  id: z.uuid(),
  amountMinor: MinorAmount,
  currency: z.string().length(3),
  status: WithdrawalStatus,
  account: z.object({ bankName: z.string(), accountLast4: z.string(), accountName: z.string() }),
  failureReason: z.string().nullable(),
  createdAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
});
export type Withdrawal = z.infer<typeof Withdrawal>;
export const WithdrawalList = z.object({ items: z.array(Withdrawal), nextCursor: z.string().nullable() });
export type WithdrawalList = z.infer<typeof WithdrawalList>;

// ── Admin ───────────────────────────────────────────────────────────────
export const AdminPaymentQuery = z.object({
  status: PaymentStatus.optional(),
  kind: PaymentKind.optional(),
  /** Exact payment reference. */
  q: z.string().trim().max(80).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminPaymentQuery = z.infer<typeof AdminPaymentQuery>;

export const AdminPayment = z.object({
  id: z.uuid(),
  reference: z.string(),
  provider: z.string(),
  kind: PaymentKind,
  status: PaymentStatus,
  amountMinor: MinorAmount,
  providerFeeMinor: MinorAmount.nullable(),
  currency: z.string().length(3),
  payer: Person,
  creator: Person,
  story: StoryRef.nullable(),
  createdAt: z.iso.datetime(),
  paidAt: z.iso.datetime().nullable(),
});
export type AdminPayment = z.infer<typeof AdminPayment>;
export const AdminPaymentList = z.object({ items: z.array(AdminPayment), nextCursor: z.string().nullable() });
export type AdminPaymentList = z.infer<typeof AdminPaymentList>;

export const AdminWithdrawalQuery = z.object({
  status: WithdrawalStatus.optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminWithdrawalQuery = z.infer<typeof AdminWithdrawalQuery>;

export const AdminWithdrawal = Withdrawal.extend({
  creator: Person,
  providerRef: z.string().nullable(),
  attempts: z.number().int(),
  /** Admins may retry a withdrawal that is stuck before the bank has it. */
  canRetry: z.boolean(),
});
export type AdminWithdrawal = z.infer<typeof AdminWithdrawal>;
export const AdminWithdrawalList = z.object({ items: z.array(AdminWithdrawal), nextCursor: z.string().nullable() });
export type AdminWithdrawalList = z.infer<typeof AdminWithdrawalList>;

export const ReconciliationDrift = z.object({
  walletId: z.uuid(),
  ownerType: z.string(),
  ownerId: z.uuid(),
  bucket: z.enum(['available', 'pending']),
  cachedMinor: z.string(),
  ledgerMinor: z.string(),
});
export type ReconciliationDrift = z.infer<typeof ReconciliationDrift>;

/** Cached wallet balances checked against the ledger, plus every transaction's balance. */
export const ReconciliationReport = z.object({
  id: z.uuid(),
  ranAt: z.iso.datetime(),
  walletsChecked: z.number().int(),
  entriesChecked: z.number().int(),
  unbalancedTxns: z.array(z.uuid()),
  drifts: z.array(ReconciliationDrift),
  ok: z.boolean(),
});
export type ReconciliationReport = z.infer<typeof ReconciliationReport>;
export const ReconciliationLatest = z.object({ report: ReconciliationReport.nullable() });
export type ReconciliationLatest = z.infer<typeof ReconciliationLatest>;

export const PaymentsOverview = z.object({
  currency: z.string().length(3),
  /** Last 30 days. */
  grossMinor: MinorAmount,
  platformMinor: MinorAmount,
  paymentsCount: z.number().int(),
  /** Owed to creators right now (pending + available + in transit). */
  creatorLiabilityMinor: MinorAmount,
  withdrawalsWaiting: z.number().int(),
  withdrawalsFailed: z.number().int(),
});
export type PaymentsOverview = z.infer<typeof PaymentsOverview>;
