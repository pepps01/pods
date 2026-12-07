import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../../../platform/config/env';
import { ConflictError, ValidationError } from '../../../platform/http/app-error';
import type { MqService } from '../../../platform/mq/mq.service';
import { FAKE_FAILING_SUFFIX, FAKE_MISSING_ACCOUNT, FakeProvider } from '../../../platform/payments/fake.provider';
import { estimateTransferFee, PaymentProviderError } from '../../../platform/payments/payment-provider.port';
import { PaystackProvider } from '../../../platform/payments/paystack.provider';
import { actor, fakeUow, noLimits } from '../../__tests__/fakes';
import { MAX_SEND_ATTEMPTS, saleLines, splitSale, SYSTEM_OWNER_ID } from '../models/payment.model';
import { InMemoryLedgerRepository, InMemoryPaymentsRepository } from '../repositories/payments.repositories.memory';
import { InMemoryEarningsRepository, InMemoryPayoutsRepository } from '../repositories/payouts.repositories.memory';
import { ClearingService } from '../services/clearing.service';
import { EarningsService } from '../services/earnings.service';
import { LedgerService } from '../services/ledger.service';
import { PayoutAccountsService } from '../services/payout-accounts.service';
import { ReconciliationService } from '../services/reconciliation.service';
import { WithdrawalsService } from '../services/withdrawals.service';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const DAY = 86_400_000;
const env = { PLATFORM_FEE_BPS: 2000, EARNINGS_PENDING_DAYS: 3 } as Env;
const writer = actor(WRITER, 'creator');

describe('earnings, clearing, withdrawals and reconciliation', () => {
  let ledgerRepo: InMemoryLedgerRepository;
  let payouts: InMemoryPayoutsRepository;
  let provider: FakeProvider;
  let ledger: LedgerService;
  let clearing: ClearingService;
  let accounts: PayoutAccountsService;
  let withdrawals: WithdrawalsService;
  let earnings: EarningsService;
  let reconciliation: ReconciliationService;
  let events: { key: string; payload: Record<string, unknown> }[];
  const t0 = new Date('2026-12-01T10:00:00Z');

  beforeEach(() => {
    ledgerRepo = new InMemoryLedgerRepository();
    const payments = new InMemoryPaymentsRepository();
    payouts = new InMemoryPayoutsRepository();
    provider = new FakeProvider('http://localhost:3000');
    events = [];
    const mq = { publish: (key: string, payload: Record<string, unknown>) => (events.push({ key, payload }), true) } as unknown as MqService;
    ledger = new LedgerService(ledgerRepo);
    clearing = new ClearingService(ledgerRepo, fakeUow, ledger);
    accounts = new PayoutAccountsService(payouts, provider, noLimits);
    withdrawals = new WithdrawalsService(payouts, payments, provider, fakeUow, ledger, noLimits, mq);
    earnings = new EarningsService(new InMemoryEarningsRepository(ledgerRepo, payments), payouts, env, ledger);
    reconciliation = new ReconciliationService(ledgerRepo);
  });

  /** A paid sale for the writer, pending until `at + 3 days`. Returns the writer's share. */
  const sale = async (gross: bigint, at = t0) => {
    const split = splitSale(gross, 0n, env.PLATFORM_FEE_BPS);
    await ledger.post(saleLines(WRITER, split, new Date(at.getTime() + 3 * DAY)), { type: 'purchase', id: crypto.randomUUID() }, 'NGN', {} as never);
    return split.creator;
  };
  const summary = () => earnings.summary(writer);
  const addAccount = (accountNumber = '0123456789') => accounts.save(writer, { bankCode: '058', accountNumber });

  describe('clearing', () => {
    it('keeps earnings pending for 3 days, then makes them available exactly once', async () => {
      const share = await sale(1_000_000n); // ₦10,000 → writer ₦8,000
      expect(share).toBe(800_000n);
      let s = await summary();
      expect([s.pendingMinor, s.availableMinor, s.lifetimeMinor]).toEqual([800_000n, 0n, 800_000n]);
      expect(s.nextRelease?.at.getTime()).toBe(t0.getTime() + 3 * DAY);

      expect((await clearing.clearDue(new Date(t0.getTime() + 3 * DAY - 1))).cleared).toBe(0);
      expect(await clearing.clearDue(new Date(t0.getTime() + 3 * DAY))).toEqual({ cleared: 1, amountMinor: 800_000n });
      expect((await clearing.clearDue(new Date(t0.getTime() + 10 * DAY))).cleared).toBe(0);

      s = await summary();
      expect([s.pendingMinor, s.availableMinor, s.lifetimeMinor]).toEqual([0n, 800_000n, 800_000n]);
      expect(s.nextRelease).toBeNull();
      expect(s.minWithdrawalMinor).toBe(500_000n);
      expect((await reconciliation.run()).ok).toBe(true);
    });

    it('clears each sale on its own date', async () => {
      await sale(100_000n, t0);
      await sale(200_000n, new Date(t0.getTime() + 2 * DAY));
      expect((await clearing.clearDue(new Date(t0.getTime() + 4 * DAY))).amountMinor).toBe(80_000n);
      const s = await summary();
      expect([s.availableMinor, s.pendingMinor]).toEqual([80_000n, 160_000n]);
    });
  });

  describe('payout accounts', () => {
    it('verifies the account name with the bank before saving', async () => {
      expect(await accounts.resolve(writer, { bankCode: '058', accountNumber: '0123456789' })).toEqual({
        accountName: 'TEST ACCOUNT 6789',
        bankName: 'Guaranty Trust Bank',
      });
      await expect(accounts.resolve(writer, { bankCode: '058', accountNumber: FAKE_MISSING_ACCOUNT })).rejects.toBeInstanceOf(ValidationError);
      await expect(accounts.resolve(writer, { bankCode: 'nope', accountNumber: '0123456789' })).rejects.toBeInstanceOf(ValidationError);
      const a = await addAccount();
      expect(a).toMatchObject({ accountLast4: '6789', accountName: 'TEST ACCOUNT 6789', recipientCode: 'RCP_fake_058_0123456789' });
      // A new account replaces the old one.
      await addAccount('1111111111');
      expect(payouts.accounts).toHaveLength(1);
      expect((await accounts.get(writer))?.accountLast4).toBe('1111');
    });
  });

  describe('withdrawals', () => {
    const fund = async (gross = 1_000_000n) => {
      await sale(gross);
      await clearing.clearDue(new Date(t0.getTime() + 3 * DAY));
    };

    it('needs a bank account and enough available balance', async () => {
      await fund();
      await expect(withdrawals.request(writer, 500_000n)).rejects.toBeInstanceOf(ValidationError);
      await addAccount();
      await expect(withdrawals.request(writer, 900_000n)).rejects.toBeInstanceOf(ValidationError);
    });

    it('pays out: balance moves to the bank, the platform pays the transfer fee, the ledger balances', async () => {
      await fund();
      await addAccount();
      const w = await withdrawals.request(writer, 500_000n);
      expect(w).toMatchObject({ status: 'paid', attempts: 1, accountLast4: '6789' });
      const s = await summary();
      expect([s.availableMinor, s.inTransitMinor, s.withdrawnMinor]).toEqual([300_000n, 0n, 500_000n]);
      const platform = await ledger.wallet({ type: 'platform', id: SYSTEM_OWNER_ID }, 'NGN');
      expect(platform?.availableMinor).toBe(200_000n - estimateTransferFee(500_000n));
      const payoutsWallet = await ledger.wallet({ type: 'payouts', id: SYSTEM_OWNER_ID }, 'NGN');
      expect(payoutsWallet?.availableMinor).toBe(0n);
      expect(events).toContainEqual({ key: 'withdrawal.paid', payload: { withdrawalId: w.id, creatorId: WRITER, amountMinor: '500000' } });
      const run = await reconciliation.run();
      expect(run).toMatchObject({ ok: true, drifts: [], unbalancedTxns: [] });
    });

    it('returns the money when the bank rejects the transfer', async () => {
      await fund();
      await addAccount(`012345${FAKE_FAILING_SUFFIX}`);
      const w = await withdrawals.request(writer, 600_000n);
      expect(w.status).toBe('failed');
      expect(w.failureReason).toMatch(/could not credit/);
      expect((await summary()).availableMinor).toBe(800_000n);
      expect(events.map((e) => e.key)).toContain('withdrawal.failed');
      expect((await reconciliation.run()).ok).toBe(true);
    });

    it('retries with backoff when the provider is down, then waits for an admin', async () => {
      await fund();
      await addAccount();
      const real = provider.initTransfer.bind(provider);
      let down = true;
      provider.initTransfer = async (input) => {
        if (down) throw new PaymentProviderError('timeout');
        return real(input);
      };
      const now = new Date();
      const w = await withdrawals.request(writer, 500_000n, now);
      expect(w).toMatchObject({ status: 'requested', attempts: 1 });
      expect(w.nextAttemptAt!.getTime()).toBe(now.getTime() + 2 * 60_000);
      // Money is held while it is on its way, and a second request is refused.
      expect((await summary()).inTransitMinor).toBe(500_000n);
      await expect(withdrawals.request(writer, 500_000n)).rejects.toBeInstanceOf(ConflictError);

      let at = now;
      for (let i = 1; i < MAX_SEND_ATTEMPTS; i++) {
        at = new Date(at.getTime() + 60 * 60_000);
        expect(await withdrawals.processDue(at)).toBe(1);
      }
      const stuck = (await payouts.findWithdrawal(w.id))!;
      expect(stuck).toMatchObject({ status: 'requested', attempts: MAX_SEND_ATTEMPTS, nextAttemptAt: null });
      expect(withdrawals.canRetry(stuck)).toBe(true);
      expect(await withdrawals.processDue(new Date(at.getTime() + 365 * DAY))).toBe(0);

      down = false;
      expect((await withdrawals.retry(w.id)).status).toBe('paid');
      expect((await reconciliation.run()).ok).toBe(true);
    });

    it('ignores a repeated provider answer', async () => {
      await fund();
      await addAccount();
      const w = await withdrawals.request(writer, 500_000n);
      const t = (await provider.fetchTransfer(w.reference))!;
      expect(await withdrawals.applyTransfer(t)).toBe('duplicate');
      expect(await withdrawals.applyTransfer({ ...t, eventId: 'transfer.success:other' })).toBe('duplicate');
      expect((await summary()).withdrawnMinor).toBe(500_000n);
      expect((await reconciliation.run()).ok).toBe(true);
    });

    it('checks on transfers stuck in processing', async () => {
      await fund();
      await addAccount();
      const real = provider.initTransfer.bind(provider);
      provider.initTransfer = async (input) => ({ ...(await real(input)), status: 'pending' });
      const w = await withdrawals.request(writer, 500_000n);
      expect(w.status).toBe('processing');
      expect(await withdrawals.verifyStale(new Date())).toBe(0);
      expect(await withdrawals.verifyStale(new Date(Date.now() + 31 * 60_000))).toBe(1);
      expect((await payouts.findWithdrawal(w.id))!.status).toBe('paid');
    });

    it('stays balanced over many random sales, clearings and withdrawals', async () => {
      await addAccount();
      let seed = 7;
      const rand = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31), seed / 2 ** 31);
      let day = 0;
      for (let i = 0; i < 60; i++) {
        const at = new Date(t0.getTime() + day * DAY);
        if (rand() < 0.6) await sale(BigInt(10_000 + Math.floor(rand() * 2_000_000)), at);
        await clearing.clearDue(at);
        const available = (await summary()).availableMinor;
        if (available >= 500_000n && rand() < 0.4) {
          const amount = 500_000n + BigInt(Math.floor(rand() * Number(available - 500_000n)));
          await withdrawals.request(writer, amount, at);
        }
        day += rand() < 0.5 ? 1 : 0;
      }
      const run = await reconciliation.run();
      expect(run.ok).toBe(true);
      const s = await summary();
      expect(s.lifetimeMinor).toBe(s.availableMinor + s.pendingMinor + s.inTransitMinor + s.withdrawnMinor);
    });
  });

  describe('reconciliation', () => {
    it('reports a cached balance that drifted from the ledger', async () => {
      await sale(100_000n);
      ledgerRepo.wallets.find((w) => w.ownerType === 'creator')!.pendingMinor += 1n;
      const run = await reconciliation.run();
      expect(run.ok).toBe(false);
      expect(run.drifts).toEqual([expect.objectContaining({ ownerType: 'creator', bucket: 'pending', cachedMinor: '80001', ledgerMinor: '80000' })]);
      expect(await reconciliation.latest()).toEqual(run);
    });
  });
});

describe('Paystack payouts', () => {
  const secret = 'sk_test_payouts';
  const sign = (b: Buffer) => createHmac('sha512', secret).update(b).digest('hex');

  it('reads signed transfer webhooks', () => {
    const body = Buffer.from(
      JSON.stringify({ event: 'transfer.failed', data: { id: 9, reference: 'wd_abc', transfer_code: 'TRF_1', status: 'failed', reason: 'Account closed' } }),
    );
    const r = new PaystackProvider(secret).verifyWebhook(body, { 'x-paystack-signature': sign(body) });
    expect(r).toMatchObject({ ok: true, charge: null, transfer: { reference: 'wd_abc', status: 'failed', transferCode: 'TRF_1', failureReason: 'Account closed' } });
  });

  it('resolves accounts, and treats an unknown account as not found', async () => {
    const http = (async (url: string) =>
      String(url).includes('0000000000')
        ? new Response(JSON.stringify({ status: false, message: 'Could not resolve account name' }), { status: 422 })
        : new Response(JSON.stringify({ status: true, data: { account_name: 'ADA OBI' } }), { status: 200 })) as typeof fetch;
    const p = new PaystackProvider(secret, 'https://api.paystack.test', http);
    expect(await p.resolveAccount('0123456789', '058')).toEqual({ accountName: 'ADA OBI' });
    expect(await p.resolveAccount('0000000000', '058')).toBeNull();
  });

  it('starts a transfer with our reference and maps OTP to pending', async () => {
    let sent: Record<string, unknown> = {};
    const http = (async (_url: string, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ status: true, data: { reference: 'wd_x', transfer_code: 'TRF_2', status: 'otp' } }), { status: 200 });
    }) as typeof fetch;
    const p = new PaystackProvider(secret, 'https://api.paystack.test', http);
    const t = await p.initTransfer({ reference: 'wd_x', amountMinor: 500_000n, currency: 'NGN', recipientCode: 'RCP_1', reason: 'Pods earnings' });
    expect(sent).toMatchObject({ source: 'balance', amount: 500_000, recipient: 'RCP_1', reference: 'wd_x' });
    expect(t).toMatchObject({ status: 'pending', transferCode: 'TRF_2' });
  });
});
