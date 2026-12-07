import { sql } from 'drizzle-orm';
import { bigint, boolean, char, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { id, timestamps } from './_columns';
import { users } from './identity';
import { stories } from './stories';

// Money tables (BUILD_PLAN §3 "Money"). Amounts are BIGINT minor units, read as bigint.

export const paymentKindEnum = pgEnum('payment_kind', ['purchase', 'tip']);
export const paymentStatusEnum = pgEnum('payment_status', ['initiated', 'succeeded', 'failed', 'refunded']);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull(),
    /** Our reference, sent to the provider and echoed back in its webhooks. */
    reference: text('reference').notNull(),
    kind: paymentKindEnum('kind').notNull(),
    /** The creator who is paid. */
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    storyId: uuid('story_id').references(() => stories.id, { onDelete: 'set null' }),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    /** What the provider kept, once known. */
    providerFeeMinor: bigint('provider_fee_minor', { mode: 'bigint' }),
    status: paymentStatusEnum('status').notNull().default('initiated'),
    /** Tip message. */
    message: text('message'),
    /** Last provider payload for this payment (for support and reconciliation). */
    raw: jsonb('raw'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('payments_provider_reference_uq').on(t.provider, t.reference),
    index('payments_user_idx').on(t.userId, t.createdAt.desc()),
    index('payments_creator_idx').on(t.creatorId, t.createdAt.desc()),
    check('payments_amount_ck', sql`${t.amountMinor} > 0`),
  ],
);

/** Every provider event we receive, once. Replays hit the unique index and are ignored. */
export const paymentEvents = pgTable(
  'payment_events',
  {
    id: id(),
    provider: text('provider').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('payment_events_provider_event_uq').on(t.provider, t.providerEventId)],
);

/** A purchase that is not refunded is the reader's entitlement to the story. */
export const purchases = pgTable(
  'purchases',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'restrict' }),
    priceMinor: bigint('price_minor', { mode: 'bigint' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('purchases_payment_uq').on(t.paymentId),
    uniqueIndex('purchases_entitlement_uq').on(t.userId, t.storyId).where(sql`${t.refundedAt} is null`),
    index('purchases_story_idx').on(t.storyId),
  ],
);

export const tips = pgTable(
  'tips',
  {
    id: id(),
    fromUserId: uuid('from_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storyId: uuid('story_id').references(() => stories.id, { onDelete: 'set null' }),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => payments.id, { onDelete: 'restrict' }),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    message: text('message'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('tips_payment_uq').on(t.paymentId), index('tips_creator_idx').on(t.creatorId, t.createdAt.desc())],
);

/** `payouts` holds withdrawals on their way to creators' banks. */
export const walletOwnerEnum = pgEnum('wallet_owner', ['creator', 'platform', 'provider_clearing', 'payouts']);

/**
 * Cached balances (credits minus debits, per bucket). The ledger is the truth; a nightly
 * job (M7) reconciles these against it. Platform and clearing wallets use the nil uuid.
 */
export const wallets = pgTable(
  'wallets',
  {
    id: id(),
    ownerType: walletOwnerEnum('owner_type').notNull(),
    ownerId: uuid('owner_id').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    availableMinor: bigint('available_minor', { mode: 'bigint' }).notNull().default(sql`0`),
    pendingMinor: bigint('pending_minor', { mode: 'bigint' }).notNull().default(sql`0`),
    ...timestamps,
  },
  (t) => [uniqueIndex('wallets_owner_uq').on(t.ownerType, t.ownerId, t.currency)],
);

export const ledgerDirectionEnum = pgEnum('ledger_direction', ['debit', 'credit']);
export const ledgerBucketEnum = pgEnum('ledger_bucket', ['pending', 'available']);

/** Double-entry: the entries of one txn_id always balance (enforced by the ledger service). */
export const ledgerEntries = pgTable(
  'ledger_entries',
  {
    id: id(),
    txnId: uuid('txn_id').notNull(),
    walletId: uuid('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'restrict' }),
    direction: ledgerDirectionEnum('direction').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    bucket: ledgerBucketEnum('bucket').notNull(),
    /** What caused it: `purchase`, `tip`, later `withdrawal`, `refund`, `clearing`. */
    refType: text('ref_type').notNull(),
    refId: uuid('ref_id').notNull(),
    /** For pending credits: when the clearing job (M7) may move them to available. */
    availableAt: timestamp('available_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ledger_wallet_idx').on(t.walletId, t.createdAt),
    index('ledger_txn_idx').on(t.txnId),
    index('ledger_ref_idx').on(t.refType, t.refId),
    index('ledger_clearing_idx').on(t.availableAt).where(sql`${t.bucket} = 'pending' and ${t.direction} = 'credit'`),
    check('ledger_amount_ck', sql`${t.amountMinor} > 0`),
    // A pending credit clears once: its clearing transaction refers to it by id.
    uniqueIndex('ledger_clearing_once_uq').on(t.refId).where(sql`${t.refType} = 'clearing' and ${t.direction} = 'debit'`),
  ],
);

/** Where a creator is paid. One per creator; saving a new one replaces it. */
export const payoutAccounts = pgTable(
  'payout_accounts',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    bankCode: text('bank_code').notNull(),
    bankName: text('bank_name').notNull(),
    /** Only the last 4 digits are kept; the provider holds the full number in the recipient. */
    accountLast4: char('account_last4', { length: 4 }).notNull(),
    /** As the bank reports it (name verification). */
    accountName: text('account_name').notNull(),
    recipientCode: text('recipient_code').notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex('payout_accounts_creator_uq').on(t.creatorId)],
);

export const withdrawalStatusEnum = pgEnum('withdrawal_status', ['requested', 'processing', 'paid', 'failed']);

/**
 * A creator's request to be paid. The account details are copied in, so the history stays
 * right after the creator changes their account.
 */
export const withdrawals = pgTable(
  'withdrawals',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    walletId: uuid('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'restrict' }),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    status: withdrawalStatusEnum('status').notNull().default('requested'),
    provider: text('provider').notNull(),
    /** Our transfer reference; the provider rejects a second transfer with the same one. */
    reference: text('reference').notNull(),
    /** The provider's id for the transfer, once it has one. */
    providerRef: text('provider_ref'),
    recipientCode: text('recipient_code').notNull(),
    bankName: text('bank_name').notNull(),
    accountLast4: char('account_last4', { length: 4 }).notNull(),
    accountName: text('account_name').notNull(),
    failureReason: text('failure_reason'),
    attempts: integer('attempts').notNull().default(0),
    /** When the payout job should (re)try sending it. Null = waiting for an admin. */
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('withdrawals_reference_uq').on(t.provider, t.reference),
    index('withdrawals_creator_idx').on(t.creatorId, t.createdAt.desc()),
    index('withdrawals_due_idx').on(t.nextAttemptAt).where(sql`${t.status} = 'requested'`),
    index('withdrawals_status_idx').on(t.status, t.updatedAt),
    check('withdrawals_amount_ck', sql`${t.amountMinor} > 0`),
  ],
);

/** Results of the reconciliation job: cached balances against the ledger. */
export const reconciliationRuns = pgTable('reconciliation_runs', {
  id: id(),
  ranAt: timestamp('ran_at', { withTimezone: true }).notNull().defaultNow(),
  walletsChecked: integer('wallets_checked').notNull(),
  entriesChecked: integer('entries_checked').notNull(),
  unbalancedTxns: jsonb('unbalanced_txns').$type<string[]>().notNull(),
  drifts: jsonb('drifts')
    .$type<{ walletId: string; ownerType: string; ownerId: string; bucket: 'available' | 'pending'; cachedMinor: string; ledgerMinor: string }[]>()
    .notNull(),
  ok: boolean('ok').notNull(),
});
