/** Domain models for payments, entitlements and the ledger. Money is always bigint minor units. */

export type PaymentKind = 'purchase' | 'tip';
export type PaymentStatus = 'initiated' | 'succeeded' | 'failed' | 'refunded';

export interface Payment {
  id: string;
  userId: string;
  provider: string;
  reference: string;
  kind: PaymentKind;
  creatorId: string;
  storyId: string | null;
  amountMinor: bigint;
  currency: string;
  providerFeeMinor: bigint | null;
  status: PaymentStatus;
  message: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

export type NewPayment = Pick<Payment, 'userId' | 'provider' | 'reference' | 'kind' | 'creatorId' | 'storyId' | 'amountMinor' | 'currency' | 'message'>;

export interface ProviderEventRecord {
  provider: string;
  providerEventId: string;
  type: string;
  payload: unknown;
}

export type WalletOwner = 'creator' | 'platform' | 'provider_clearing' | 'payouts';
/** Platform and clearing wallets are not owned by a user. */
export const SYSTEM_OWNER_ID = '00000000-0000-0000-0000-000000000000';

export interface Wallet {
  id: string;
  ownerType: WalletOwner;
  ownerId: string;
  currency: string;
  availableMinor: bigint;
  pendingMinor: bigint;
}

export type LedgerBucket = 'pending' | 'available';

/** One side of a ledger transaction, before it is written. */
export interface LedgerLine {
  owner: { type: WalletOwner; id: string };
  direction: 'debit' | 'credit';
  amountMinor: bigint;
  bucket: LedgerBucket;
  availableAt?: Date | null;
}

export interface LedgerEntry {
  id: string;
  txnId: string;
  walletId: string;
  direction: 'debit' | 'credit';
  amountMinor: bigint;
  bucket: LedgerBucket;
  refType: string;
  refId: string;
  availableAt: Date | null;
  createdAt: Date;
}

export class UnbalancedLedgerError extends Error {}

/**
 * How one sale or tip is shared out. The platform takes `feeBps` of the gross; the
 * creator gets the rest after the provider's fee (PRD §8). Never negative, and the
 * parts always add up: clearing = creator + platform = gross − providerFee.
 */
export function splitSale(gross: bigint, providerFee: bigint, feeBps: number) {
  if (gross <= 0n) throw new RangeError('gross must be positive');
  const provider = providerFee < 0n ? 0n : providerFee > gross ? gross : providerFee;
  const received = gross - provider;
  const wanted = (gross * BigInt(feeBps) + 5_000n) / 10_000n; // rounded half up
  const platform = wanted > received ? received : wanted;
  return { received, platform, creator: received - platform, provider };
}

/** Ledger lines for a paid sale or tip (see BUILD_PLAN "Ledger"). Zero lines are dropped. */
export function saleLines(
  creatorId: string,
  split: ReturnType<typeof splitSale>,
  availableAt: Date,
): LedgerLine[] {
  const lines: LedgerLine[] = [
    { owner: { type: 'provider_clearing', id: SYSTEM_OWNER_ID }, direction: 'debit', amountMinor: split.received, bucket: 'available' },
    { owner: { type: 'creator', id: creatorId }, direction: 'credit', amountMinor: split.creator, bucket: 'pending', availableAt },
    { owner: { type: 'platform', id: SYSTEM_OWNER_ID }, direction: 'credit', amountMinor: split.platform, bucket: 'available' },
  ];
  return lines.filter((l) => l.amountMinor > 0n);
}

/** Debits equal credits, and every amount is positive. */
export function assertBalanced(lines: LedgerLine[]) {
  if (!lines.length) throw new UnbalancedLedgerError('empty transaction');
  let net = 0n;
  for (const l of lines) {
    if (l.amountMinor <= 0n) throw new UnbalancedLedgerError('amounts must be positive');
    net += l.direction === 'debit' ? l.amountMinor : -l.amountMinor;
  }
  if (net !== 0n) throw new UnbalancedLedgerError(`debits and credits differ by ${net}`);
}

// ── Payouts (M7) ────────────────────────────────────────────────────────

export type WithdrawalStatus = 'requested' | 'processing' | 'paid' | 'failed';

export interface PayoutAccount {
  id: string;
  creatorId: string;
  provider: string;
  bankCode: string;
  bankName: string;
  accountLast4: string;
  accountName: string;
  recipientCode: string;
  verifiedAt: Date;
}

export interface Withdrawal {
  id: string;
  creatorId: string;
  walletId: string;
  amountMinor: bigint;
  currency: string;
  status: WithdrawalStatus;
  provider: string;
  reference: string;
  providerRef: string | null;
  recipientCode: string;
  bankName: string;
  accountLast4: string;
  accountName: string;
  failureReason: string | null;
  attempts: number;
  nextAttemptAt: Date | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewWithdrawal = Pick<
  Withdrawal,
  'creatorId' | 'walletId' | 'amountMinor' | 'currency' | 'provider' | 'reference' | 'recipientCode' | 'bankName' | 'accountLast4' | 'accountName' | 'nextAttemptAt'
>;

/** A pending creator credit whose pending period is over. */
export interface DueCredit {
  entryId: string;
  creatorId: string;
  amountMinor: bigint;
}

const creator = (id: string) => ({ type: 'creator' as const, id });
const PAYOUTS = { type: 'payouts' as const, id: SYSTEM_OWNER_ID };
const CLEARING = { type: 'provider_clearing' as const, id: SYSTEM_OWNER_ID };
const PLATFORM = { type: 'platform' as const, id: SYSTEM_OWNER_ID };

/** Pending → available, within the creator's wallet. */
export const clearingLines = (creatorId: string, amount: bigint): LedgerLine[] => [
  { owner: creator(creatorId), direction: 'debit', amountMinor: amount, bucket: 'pending' },
  { owner: creator(creatorId), direction: 'credit', amountMinor: amount, bucket: 'available' },
];

/** A withdrawal request moves the money out of the creator's balance into "on its way". */
export const withdrawalLines = (creatorId: string, amount: bigint): LedgerLine[] => [
  { owner: creator(creatorId), direction: 'debit', amountMinor: amount, bucket: 'available' },
  { owner: PAYOUTS, direction: 'credit', amountMinor: amount, bucket: 'available' },
];

/**
 * The bank has it: the money leaves our provider balance. The platform pays the transfer
 * fee, so the creator receives the full amount.
 */
export function payoutSettledLines(amount: bigint, transferFee: bigint): LedgerLine[] {
  const lines: LedgerLine[] = [
    { owner: PAYOUTS, direction: 'debit', amountMinor: amount, bucket: 'available' },
    { owner: CLEARING, direction: 'credit', amountMinor: amount, bucket: 'available' },
  ];
  if (transferFee > 0n) {
    lines.push(
      { owner: PLATFORM, direction: 'debit', amountMinor: transferFee, bucket: 'available' },
      { owner: CLEARING, direction: 'credit', amountMinor: transferFee, bucket: 'available' },
    );
  }
  return lines;
}

/** The transfer failed: the money goes back to the creator's available balance. */
export const withdrawalReversalLines = (creatorId: string, amount: bigint): LedgerLine[] => [
  { owner: PAYOUTS, direction: 'debit', amountMinor: amount, bucket: 'available' },
  { owner: creator(creatorId), direction: 'credit', amountMinor: amount, bucket: 'available' },
];

/**
 * A refund reverses a sale: the creator and platform give back their shares and the platform
 * also absorbs the provider fee, so the payer gets the full amount back. The creator's share
 * must be in their available balance (pending shares are released first, in the same transaction).
 */
export function refundLines(creatorId: string, creatorShare: bigint, platformShare: bigint, providerFee: bigint): LedgerLine[] {
  const gross = creatorShare + platformShare + providerFee;
  const lines: LedgerLine[] = [
    { owner: creator(creatorId), direction: 'debit', amountMinor: creatorShare, bucket: 'available' },
    { owner: PLATFORM, direction: 'debit', amountMinor: platformShare + providerFee, bucket: 'available' },
    { owner: CLEARING, direction: 'credit', amountMinor: gross, bucket: 'available' },
  ];
  return lines.filter((l) => l.amountMinor > 0n);
}

/** Retry backoff for a transfer the provider did not accept: 2, 4, 8, 16 minutes, then wait for an admin. */
export const MAX_SEND_ATTEMPTS = 5;
export function nextAttempt(attempts: number, now: Date): Date | null {
  if (attempts >= MAX_SEND_ATTEMPTS) return null;
  return new Date(now.getTime() + 2 ** attempts * 60_000);
}

export interface ReconciliationDrift {
  walletId: string;
  ownerType: string;
  ownerId: string;
  bucket: 'available' | 'pending';
  cachedMinor: string;
  ledgerMinor: string;
}

export interface ReconciliationRun {
  id: string;
  ranAt: Date;
  walletsChecked: number;
  entriesChecked: number;
  unbalancedTxns: string[];
  drifts: ReconciliationDrift[];
  ok: boolean;
}

/** Cached balances against ledger sums. Pure, so the job and the tests share it. */
export function findDrifts(
  rows: { wallet: Wallet; ledgerAvailable: bigint; ledgerPending: bigint }[],
): ReconciliationDrift[] {
  const out: ReconciliationDrift[] = [];
  for (const { wallet: w, ledgerAvailable, ledgerPending } of rows) {
    const base = { walletId: w.id, ownerType: w.ownerType, ownerId: w.ownerId };
    if (w.availableMinor !== ledgerAvailable)
      out.push({ ...base, bucket: 'available', cachedMinor: w.availableMinor.toString(), ledgerMinor: ledgerAvailable.toString() });
    if (w.pendingMinor !== ledgerPending)
      out.push({ ...base, bucket: 'pending', cachedMinor: w.pendingMinor.toString(), ledgerMinor: ledgerPending.toString() });
  }
  return out;
}

// ── Read models (earnings dashboard, admin) ─────────────────────────────

export interface Person {
  id: string;
  username: string;
  displayName: string;
}

type StoryRef = { id: string; slug: string | null; title: string };

export interface StatementLine {
  id: string;
  type: 'sale' | 'tip' | 'withdrawal' | 'withdrawal_returned' | 'refund';
  amountMinor: bigint;
  direction: 'in' | 'out';
  currency: string;
  story: StoryRef | null;
  from: string | null;
  pendingUntil: Date | null;
  withdrawalStatus: WithdrawalStatus | null;
  createdAt: Date;
}

export interface StoryEarningsRow {
  story: StoryRef & { coverColor: string };
  sales: number;
  tips: number;
  earnedMinor: bigint;
}

export interface AdminPaymentRow extends Payment {
  payer: Person;
  creator: Person;
  story: StoryRef | null;
}
