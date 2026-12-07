// In-memory fakes for payment, entitlement and ledger tests.
import { uuidv7 } from 'uuidv7';
import { findDrifts } from '../models/payment.model';
import type {
  DueCredit,
  LedgerEntry,
  LedgerLine,
  NewPayment,
  Payment,
  PaymentStatus,
  ProviderEventRecord,
  ReconciliationRun,
  Wallet,
  WalletOwner,
} from '../models/payment.model';
import type { LedgerRepository } from './ledger.repository';
import type { PaymentsRepository } from './payments.repository';

export class InMemoryPaymentsRepository implements PaymentsRepository {
  readonly rows: (Payment & { raw: unknown })[] = [];
  readonly events: (ProviderEventRecord & { processedAt: Date | null })[] = [];
  readonly purchases: { userId: string; storyId: string; paymentId: string; priceMinor: bigint; currency: string; refundedAt: Date | null }[] = [];
  readonly tips: { fromUserId: string; creatorId: string; storyId: string | null; paymentId: string; amountMinor: bigint; message: string | null }[] = [];

  async create(input: NewPayment) {
    const p: Payment & { raw: unknown } = { ...input, id: uuidv7(), providerFeeMinor: null, status: 'initiated', paidAt: null, createdAt: new Date(), raw: null };
    this.rows.push(p);
    return { ...p };
  }
  async findByReference(provider: string, reference: string) {
    const p = this.rows.find((r) => r.provider === provider && r.reference === reference);
    return p ? { ...p } : null;
  }
  async lockById(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async refundPurchase(paymentId: string, at: Date) {
    for (const p of this.purchases) if (p.paymentId === paymentId && !p.refundedAt) p.refundedAt = at;
  }

  async lockByReference(provider: string, reference: string) {
    return this.findByReference(provider, reference);
  }
  async markPaid(id: string, p: { providerFeeMinor: bigint | null; paidAt: Date; raw: unknown }) {
    Object.assign(this.rows.find((r) => r.id === id)!, { status: 'succeeded', ...p });
  }
  async setStatus(id: string, status: PaymentStatus, raw: unknown) {
    Object.assign(this.rows.find((r) => r.id === id)!, { status, raw });
  }
  async recordEvent(e: ProviderEventRecord) {
    if (this.events.some((x) => x.provider === e.provider && x.providerEventId === e.providerEventId)) return false;
    this.events.push({ ...e, processedAt: null });
    return true;
  }
  async markEventProcessed(provider: string, id: string) {
    const e = this.events.find((x) => x.provider === provider && x.providerEventId === id);
    if (e) e.processedAt = new Date();
  }
  async hasPurchase(userId: string, storyId: string) {
    return this.purchases.some((p) => p.userId === userId && p.storyId === storyId && !p.refundedAt);
  }
  async createPurchase(p: { userId: string; storyId: string; paymentId: string; priceMinor: bigint; currency: string }) {
    if (await this.hasPurchase(p.userId, p.storyId)) return false;
    this.purchases.push({ ...p, refundedAt: null });
    return true;
  }
  async createTip(t: { fromUserId: string; creatorId: string; storyId: string | null; paymentId: string; amountMinor: bigint; currency: string; message: string | null }) {
    this.tips.push(t);
  }
}

export class InMemoryLedgerRepository implements LedgerRepository {
  readonly wallets: Wallet[] = [];
  readonly entries: LedgerEntry[] = [];

  async findWallet(owner: { type: WalletOwner; id: string }, currency: string) {
    return this.wallets.find((w) => w.ownerType === owner.type && w.ownerId === owner.id && w.currency === currency) ?? null;
  }
  async wallet(owner: { type: WalletOwner; id: string }, currency: string) {
    const found = await this.findWallet(owner, currency);
    if (found) return found;
    const w: Wallet = { id: uuidv7(), ownerType: owner.type, ownerId: owner.id, currency, availableMinor: 0n, pendingMinor: 0n };
    this.wallets.push(w);
    return w;
  }
  async append(txnId: string, entries: (Omit<LedgerLine, 'owner'> & { walletId: string })[], ref: { type: string; id: string }) {
    for (const e of entries) {
      this.entries.push({ id: uuidv7(), txnId, walletId: e.walletId, direction: e.direction, amountMinor: e.amountMinor, bucket: e.bucket, refType: ref.type, refId: ref.id, availableAt: e.availableAt ?? null, createdAt: new Date() });
      const w = this.wallets.find((x) => x.id === e.walletId)!;
      const delta = e.direction === 'credit' ? e.amountMinor : -e.amountMinor;
      if (e.bucket === 'available') w.availableMinor += delta;
      else w.pendingMinor += delta;
    }
  }
  async entriesByRef(refType: string, refId: string) {
    return this.entries.filter((e) => e.refType === refType && e.refId === refId);
  }
  async lockWallet(walletId: string) {
    return this.wallets.find((w) => w.id === walletId)!;
  }
  async dueCredits(now: Date, limit: number): Promise<DueCredit[]> {
    const cleared = new Set(this.entries.filter((e) => e.refType === 'clearing' && e.direction === 'debit').map((e) => e.refId));
    return this.entries
      .filter((e) => e.bucket === 'pending' && e.direction === 'credit' && e.availableAt && e.availableAt <= now && !cleared.has(e.id))
      .map((e) => ({ e, w: this.wallets.find((w) => w.id === e.walletId)! }))
      .filter(({ w }) => w.ownerType === 'creator')
      .slice(0, limit)
      .map(({ e, w }) => ({ entryId: e.id, creatorId: w.ownerId, amountMinor: e.amountMinor }));
  }
  async walletSums() {
    return this.wallets.map((w) => {
      let available = 0n;
      let pending = 0n;
      for (const e of this.entries.filter((x) => x.walletId === w.id)) {
        const d = e.direction === 'credit' ? e.amountMinor : -e.amountMinor;
        if (e.bucket === 'available') available += d;
        else pending += d;
      }
      return { wallet: { ...w }, ledgerAvailable: available, ledgerPending: pending };
    });
  }
  async unbalancedTxns() {
    const net = new Map<string, bigint>();
    for (const e of this.entries) net.set(e.txnId, (net.get(e.txnId) ?? 0n) + (e.direction === 'credit' ? e.amountMinor : -e.amountMinor));
    return [...net].filter(([, v]) => v !== 0n).map(([k]) => k);
  }
  async countEntries() {
    return this.entries.length;
  }
  readonly runs: ReconciliationRun[] = [];
  async saveReconciliation(run: Omit<ReconciliationRun, 'id' | 'ranAt'>) {
    const saved = { ...run, id: uuidv7(), ranAt: new Date() };
    this.runs.push(saved);
    return saved;
  }
  async latestReconciliation() {
    return this.runs.at(-1) ?? null;
  }
  /** For tests: what reconciliation would report right now. */
  async drifts() {
    return findDrifts(await this.walletSums());
  }
}
