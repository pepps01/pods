// In-memory fakes for payout, withdrawal and earnings tests.
import { uuidv7 } from 'uuidv7';
import type { NewWithdrawal, PayoutAccount, Withdrawal, WithdrawalStatus } from '../models/payment.model';
import type { EarningsRepository } from './earnings.repository';
import type { InMemoryLedgerRepository, InMemoryPaymentsRepository } from './payments.repositories.memory';
import type { PayoutsRepository, WithdrawalPatch } from './payouts.repository';

const person = (id: string) => ({ id, username: `u${id.slice(-4)}`, displayName: `User ${id.slice(-4)}` });

export class InMemoryPayoutsRepository implements PayoutsRepository {
  readonly accounts: PayoutAccount[] = [];
  readonly rows: Withdrawal[] = [];

  async findAccount(creatorId: string) {
    return this.accounts.find((a) => a.creatorId === creatorId) ?? null;
  }
  async saveAccount(a: Omit<PayoutAccount, 'id'>) {
    const existing = this.accounts.find((x) => x.creatorId === a.creatorId);
    if (existing) return Object.assign(existing, a);
    const saved = { ...a, id: uuidv7() };
    this.accounts.push(saved);
    return saved;
  }
  async createWithdrawal(w: NewWithdrawal) {
    if (this.rows.some((x) => x.provider === w.provider && x.reference === w.reference)) throw new Error('duplicate reference');
    const now = new Date();
    const row: Withdrawal = { ...w, id: uuidv7(), status: 'requested', providerRef: null, failureReason: null, attempts: 0, paidAt: null, createdAt: now, updatedAt: now };
    this.rows.push(row);
    return { ...row };
  }
  async findWithdrawal(id: string) {
    const w = this.rows.find((x) => x.id === id);
    return w ? { ...w } : null;
  }
  async lockByReference(provider: string, reference: string) {
    const w = this.rows.find((x) => x.provider === provider && x.reference === reference);
    return w ? { ...w } : null;
  }
  async update(id: string, patch: WithdrawalPatch) {
    Object.assign(this.rows.find((x) => x.id === id)!, patch, { updatedAt: new Date() });
  }
  async claim(now: Date, limit: number, id?: string) {
    const due = this.rows
      .filter((w) => w.status === 'requested' && w.nextAttemptAt && w.nextAttemptAt <= now && (!id || w.id === id))
      .slice(0, limit);
    for (const w of due) Object.assign(w, { status: 'processing', attempts: w.attempts + 1, nextAttemptAt: null, updatedAt: now });
    return due.map((w) => ({ ...w }));
  }
  async staleProcessing(cutoff: Date, limit: number) {
    return this.rows.filter((w) => w.status === 'processing' && w.updatedAt < cutoff).slice(0, limit).map((w) => ({ ...w }));
  }
  async inFlight(creatorId: string) {
    return this.rows.filter((w) => w.creatorId === creatorId && (w.status === 'requested' || w.status === 'processing')).map((w) => ({ ...w }));
  }
  async sumPaid(creatorId: string) {
    return this.rows.filter((w) => w.creatorId === creatorId && w.status === 'paid').reduce((a, w) => a + w.amountMinor, 0n);
  }
  private sorted() {
    return [...this.rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
  }
  async listByCreator(creatorId: string, _after: unknown, limit: number) {
    return this.sorted().filter((w) => w.creatorId === creatorId).slice(0, limit);
  }
  async listAll(status: WithdrawalStatus | undefined, _after: unknown, limit: number) {
    return this.sorted()
      .filter((w) => !status || w.status === status)
      .slice(0, limit)
      .map((w) => ({ ...w, creator: person(w.creatorId) }));
  }
  async countByStatus() {
    const out: Record<WithdrawalStatus, number> = { requested: 0, processing: 0, paid: 0, failed: 0 };
    for (const w of this.rows) out[w.status]++;
    return out;
  }
}

/** Enough of the read model for service tests: totals come from the in-memory ledger. */
export class InMemoryEarningsRepository implements EarningsRepository {
  constructor(
    private readonly ledger: InMemoryLedgerRepository,
    private readonly payments: InMemoryPaymentsRepository,
  ) {}

  private credits(walletId: string) {
    return this.ledger.entries.filter((e) => e.walletId === walletId && e.direction === 'credit' && (e.refType === 'purchase' || e.refType === 'tip'));
  }
  async lifetime(walletId: string) {
    return this.credits(walletId).reduce((a, e) => a + e.amountMinor, 0n);
  }
  async nextRelease(walletId: string) {
    const cleared = new Set(this.ledger.entries.filter((e) => e.refType === 'clearing' && e.direction === 'debit').map((e) => e.refId));
    const open = this.credits(walletId).filter((e) => e.bucket === 'pending' && !cleared.has(e.id) && e.availableAt);
    if (!open.length) return null;
    const at = new Date(Math.min(...open.map((e) => e.availableAt!.getTime())));
    const amountMinor = open.filter((e) => e.availableAt!.getTime() < at.getTime() + 86_400_000).reduce((a, e) => a + e.amountMinor, 0n);
    return { amountMinor, at };
  }
  async storyEarnings(walletId: string) {
    const by = new Map<string, { sales: number; tips: number; earned: bigint }>();
    for (const e of this.credits(walletId)) {
      const p = this.payments.rows.find((x) => x.id === e.refId);
      if (!p?.storyId) continue;
      const cur = by.get(p.storyId) ?? { sales: 0, tips: 0, earned: 0n };
      if (p.kind === 'purchase') cur.sales++;
      else cur.tips++;
      cur.earned += e.amountMinor;
      by.set(p.storyId, cur);
    }
    return [...by].map(([id, v]) => ({ story: { id, slug: null, title: '', coverColor: '#000000' }, sales: v.sales, tips: v.tips, earnedMinor: v.earned }));
  }
  async statement() {
    return [];
  }
  async adminPayments() {
    return [];
  }
  async revenueSince() {
    return { grossMinor: 0n, platformMinor: 0n, count: 0 };
  }
  async creatorLiability() {
    return this.ledger.wallets.filter((w) => w.ownerType === 'creator' || w.ownerType === 'payouts').reduce((a, w) => a + w.availableMinor + w.pendingMinor, 0n);
  }
}
