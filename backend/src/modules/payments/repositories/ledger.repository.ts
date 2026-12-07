import type { Tx } from '../../../platform/db/tx';
import type { DueCredit, LedgerEntry, LedgerLine, ReconciliationRun, Wallet, WalletOwner } from '../models/payment.model';

export const LEDGER_REPOSITORY = Symbol('LedgerRepository');

/** Wallets and ledger entries. Only the ledger service writes here. */
export interface LedgerRepository {
  /** Creates the wallet on first use. */
  wallet(owner: { type: WalletOwner; id: string }, currency: string, tx: Tx): Promise<Wallet>;
  findWallet(owner: { type: WalletOwner; id: string }, currency: string, tx?: Tx): Promise<Wallet | null>;
  /** Writes the entries and moves the cached balances, in the caller's transaction. */
  append(
    txnId: string,
    entries: (Omit<LedgerLine, 'owner'> & { walletId: string })[],
    ref: { type: string; id: string },
    tx: Tx,
  ): Promise<void>;
  entriesByRef(refType: string, refId: string, tx?: Tx): Promise<LedgerEntry[]>;
  /** Locks the wallet row for the rest of the transaction, so two withdrawals cannot both spend it. */
  lockWallet(walletId: string, tx: Tx): Promise<Wallet>;

  /** Creator credits past their pending period that have not been cleared yet, oldest first. */
  dueCredits(now: Date, limit: number): Promise<DueCredit[]>;

  // ── Reconciliation ──
  /** Every wallet with its balances recomputed from the ledger. */
  walletSums(): Promise<{ wallet: Wallet; ledgerAvailable: bigint; ledgerPending: bigint }[]>;
  /** Transactions whose debits and credits differ (should be none). */
  unbalancedTxns(): Promise<string[]>;
  countEntries(): Promise<number>;
  saveReconciliation(run: Omit<ReconciliationRun, 'id' | 'ranAt'>): Promise<ReconciliationRun>;
  latestReconciliation(): Promise<ReconciliationRun | null>;
}
