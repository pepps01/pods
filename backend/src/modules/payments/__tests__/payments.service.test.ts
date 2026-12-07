import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Env } from '../../../platform/config/env';
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from '../../../platform/http/app-error';
import type { MqService } from '../../../platform/mq/mq.service';
import { FakeProvider } from '../../../platform/payments/fake.provider';
import { estimatePaystackFee } from '../../../platform/payments/payment-provider.port';
import { PaystackProvider } from '../../../platform/payments/paystack.provider';
import { actor, fakeMedia, fakeUow, noLimits } from '../../__tests__/fakes';
import { InMemoryCategoriesRepository } from '../../categories/repositories/categories.repository.memory';
import { CategoriesService } from '../../categories/services/categories.service';
import { InMemorySegmentsRepository } from '../../stories/repositories/segments.repository.memory';
import { InMemoryStoriesRepository } from '../../stories/repositories/stories.repository.memory';
import { StoriesService } from '../../stories/services/stories.service';
import type { UsersService } from '../../users/services/users.service';
import { assertBalanced, saleLines, splitSale, SYSTEM_OWNER_ID, UnbalancedLedgerError } from '../models/payment.model';
import { InMemoryLedgerRepository, InMemoryPaymentsRepository } from '../repositories/payments.repositories.memory';
import { CheckoutService } from '../services/checkout.service';
import { EntitlementsService } from '../services/entitlements.service';
import { LedgerService } from '../services/ledger.service';
import { PaymentsService } from '../services/payments.service';
import { WithdrawalsService } from '../services/withdrawals.service';
import { RefundsService } from '../services/refunds.service';
import { ClearingService } from '../services/clearing.service';
import { InMemoryPayoutsRepository } from '../repositories/payouts.repositories.memory';

const WRITER = '0193a1b2-0000-7000-8000-00000000000a';
const READER = '0193a1b2-0000-7000-8000-00000000000b';
const OTHER = '0193a1b2-0000-7000-8000-00000000000d';

const env = { WEB_ORIGIN: 'http://localhost:3000', PLATFORM_FEE_BPS: 2000, EARNINGS_PENDING_DAYS: 3 } as Env;

/** Small seeded PRNG so the property tests are repeatable. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe('splitSale and the ledger lines', () => {
  it('always adds up, never goes negative, and balances (2,000 random sales)', () => {
    const rand = rng(42);
    for (let i = 0; i < 2000; i++) {
      const gross = BigInt(1 + Math.floor(rand() * 10_000_000));
      const fee = rand() < 0.1 ? gross + 5n : BigInt(Math.floor(rand() * Number(gross) * 0.1));
      const bps = Math.floor(rand() * 10_001);
      const s = splitSale(gross, fee, bps);
      expect(s.creator + s.platform).toBe(s.received);
      expect(s.received + s.provider).toBe(gross);
      for (const v of [s.creator, s.platform, s.received, s.provider]) expect(v >= 0n).toBe(true);
      const lines = saleLines(WRITER, s, new Date());
      if (s.received > 0n) expect(() => assertBalanced(lines)).not.toThrow();
    }
  });

  it('takes 20% for the platform and the provider fee from the creator share', () => {
    // ₦200 sale, ₦3 provider fee: platform ₦40, creator ₦157.
    expect(splitSale(20_000n, 300n, 2000)).toEqual({ received: 19_700n, platform: 4_000n, creator: 15_700n, provider: 300n });
  });

  it('rejects unbalanced or empty transactions', () => {
    const owner = { type: 'platform' as const, id: SYSTEM_OWNER_ID };
    expect(() => assertBalanced([])).toThrow(UnbalancedLedgerError);
    expect(() => assertBalanced([{ owner, direction: 'credit', amountMinor: 5n, bucket: 'available' }])).toThrow(UnbalancedLedgerError);
    expect(() =>
      assertBalanced([
        { owner, direction: 'debit', amountMinor: 0n, bucket: 'available' },
        { owner, direction: 'credit', amountMinor: 0n, bucket: 'available' },
      ]),
    ).toThrow(UnbalancedLedgerError);
  });

  it('estimates Paystack local fees', () => {
    expect(estimatePaystackFee(20_000n)).toBe(300n); // ₦200 → 1.5%, no flat fee
    expect(estimatePaystackFee(500_000n)).toBe(17_500n); // ₦5,000 → ₦75 + ₦100
    expect(estimatePaystackFee(100_000_000n)).toBe(200_000n); // capped at ₦2,000
  });
});

describe('checkout and fulfilment', () => {
  let stories: InMemoryStoriesRepository;
  let writing: StoriesService;
  let payments: InMemoryPaymentsRepository;
  let ledgerRepo: InMemoryLedgerRepository;
  let provider: FakeProvider;
  let checkout: CheckoutService;
  let service: PaymentsService;
  let entitlements: EntitlementsService;
  let events: { key: string; payload: Record<string, unknown> }[];
  let refunds: RefundsService;
  let ledgerSvc: LedgerService;
  const writer = actor(WRITER, 'creator');
  const me = actor(READER, 'reader');

  beforeEach(() => {
    events = [];
    const mq = { publish: (key: string, payload: Record<string, unknown>) => (events.push({ key, payload }), true) } as unknown as MqService;
    const segments = new InMemorySegmentsRepository();
    stories = new InMemoryStoriesRepository(segments, [], [{ id: WRITER, username: 'ada', displayName: 'Ada' }]);
    writing = new StoriesService(stories, segments, fakeUow, new CategoriesService(new InMemoryCategoriesRepository([])), mq, fakeMedia());
    payments = new InMemoryPaymentsRepository();
    ledgerRepo = new InMemoryLedgerRepository();
    provider = new FakeProvider(env.WEB_ORIGIN);
    const people: Record<string, { role: string }> = { [WRITER]: { role: 'creator' }, [READER]: { role: 'reader' }, [OTHER]: { role: 'reader' } };
    const users = {
      getById: async (id: string) => {
        if (!people[id]) throw new NotFoundError('user');
        return { id, email: `${id}@example.test`, role: people[id].role, status: 'active', profile: { username: id.slice(-4), displayName: 'U' } };
      },
    } as unknown as UsersService;
    entitlements = new EntitlementsService(payments);
    checkout = new CheckoutService(payments, stories, provider, env, users, noLimits);
    const ledger = new LedgerService(ledgerRepo);
    const withdrawals = new WithdrawalsService(new InMemoryPayoutsRepository(), payments, provider, fakeUow, ledger, noLimits, mq);
    service = new PaymentsService(payments, stories, provider, fakeUow, env, ledger, users, mq, withdrawals);
    refunds = new RefundsService(payments, ledgerRepo, provider, fakeUow, ledger, mq);
    ledgerSvc = ledger;
  });

  const paidStory = async (pricing = { access: 'preview' as const, priceMinor: 20_000n, freeSegments: 1 }) => {
    const { story } = await writing.create(writer, { title: 'Paid one', segments: [{ body: 'Free.' }, { body: 'Paid.' }, { body: 'More.' }] });
    await writing.update(writer, story.id, { pricing });
    return writing.publish(writer, story.id);
  };

  /** Every ledger transaction balances, and cached balances equal the entries. */
  const ledgerIsConsistent = () => {
    const byTxn = new Map<string, bigint>();
    for (const e of ledgerRepo.entries) byTxn.set(e.txnId, (byTxn.get(e.txnId) ?? 0n) + (e.direction === 'debit' ? e.amountMinor : -e.amountMinor));
    for (const net of byTxn.values()) expect(net).toBe(0n);
    for (const w of ledgerRepo.wallets) {
      const sum = (bucket: string) =>
        ledgerRepo.entries
          .filter((e) => e.walletId === w.id && e.bucket === bucket)
          .reduce((a, e) => a + (e.direction === 'credit' ? e.amountMinor : -e.amountMinor), 0n);
      expect(w.availableMinor).toBe(sum('available'));
      expect(w.pendingMinor).toBe(sum('pending'));
    }
  };

  it('unlocks a story only after the signed webhook, and splits the money', async () => {
    const s = await paidStory();
    const { reference, authorizationUrl } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    expect(authorizationUrl).toBe(`http://localhost:3000/dev/checkout/${reference}?callback=${encodeURIComponent(`http://localhost:3000/payments/return?reference=${reference}`)}`);
    expect(await entitlements.unlocked(me, s)).toBe(false);

    expect(await service.fakeComplete(reference, 'success')).toBe('fulfilled');
    expect(await entitlements.unlocked(me, s)).toBe(true);
    expect((await service.result(me, reference)).payment.status).toBe('succeeded');

    const creator = ledgerRepo.wallets.find((w) => w.ownerType === 'creator')!;
    const platform = ledgerRepo.wallets.find((w) => w.ownerType === 'platform')!;
    expect(creator).toMatchObject({ ownerId: WRITER, pendingMinor: 15_700n, availableMinor: 0n });
    expect(platform.availableMinor).toBe(4_000n);
    const pending = ledgerRepo.entries.find((e) => e.bucket === 'pending')!;
    expect(pending.availableAt!.getTime() - Date.now()).toBeGreaterThan(3 * 86_400_000 - 5_000);
    expect(events).toContainEqual({ key: 'payment.succeeded', payload: expect.objectContaining({ kind: 'purchase', creatorId: WRITER, amountMinor: '20000' }) });
    ledgerIsConsistent();
  });

  describe('refunds', () => {
    const bought = async () => {
      const s = await paidStory();
      const { reference } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
      await service.fakeComplete(reference, 'success');
      return { s, payment: (await payments.findByReference('fake', reference))! };
    };

    it('reverses a pending sale, relocks the story and refunds the payer in full', async () => {
      const { s, payment } = await bought();
      const r = await refunds.refund(payment.id, 'Bought by mistake');
      expect(r.creatorShareMinor).toBe(15_700n);
      expect(provider.refunds).toEqual([{ reference: payment.reference, amountMinor: 20_000n }]);
      expect(await entitlements.unlocked(me, s)).toBe(false);
      expect((await payments.findByReference('fake', payment.reference))!.status).toBe('refunded');
      const creator = ledgerRepo.wallets.find((w) => w.ownerType === 'creator')!;
      expect(creator).toMatchObject({ pendingMinor: 0n, availableMinor: 0n });
      // The released share is never cleared a second time.
      expect((await new ClearingService(ledgerRepo, fakeUow, ledgerSvc).clearDue(new Date(Date.now() + 10 * 86_400_000))).cleared).toBe(0);
      ledgerIsConsistent();
    });

    it('refuses twice, and refuses unpaid payments', async () => {
      const { payment } = await bought();
      await refunds.refund(payment.id, 'Duplicate');
      await expect(refunds.refund(payment.id, 'Again')).rejects.toBeInstanceOf(ConflictError);
      const s = await paidStory();
      const { reference } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
      const unpaid = (await payments.findByReference('fake', reference))!;
      await expect(refunds.refund(unpaid.id, 'Nope')).rejects.toBeInstanceOf(ConflictError);
      ledgerIsConsistent();
    });

    it('refuses when the writer has already spent the share', async () => {
      const { payment } = await bought();
      await new ClearingService(ledgerRepo, fakeUow, ledgerSvc).clearDue(new Date(Date.now() + 10 * 86_400_000));
      const w = ledgerRepo.wallets.find((x) => x.ownerType === 'creator')!;
      w.availableMinor = 0n; // as if withdrawn
      await expect(refunds.refund(payment.id, 'Late')).rejects.toBeInstanceOf(ConflictError);
      expect(provider.refunds).toHaveLength(0);
    });
  });

  it('ignores replayed webhooks', async () => {
    const s = await paidStory();
    const { reference } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    const payment = (await payments.findByReference('fake', reference))!;
    const { raw, headers } = provider.signedWebhook('success', payment);
    expect(await service.handleWebhook('fake', raw, headers)).toBe('fulfilled');
    expect(await service.handleWebhook('fake', raw, headers)).toBe('duplicate');
    expect(await service.handleWebhook('fake', raw, headers)).toBe('duplicate');
    expect(payments.purchases).toHaveLength(1);
    expect(new Set(ledgerRepo.entries.map((e) => e.txnId)).size).toBe(1);
    ledgerIsConsistent();
  });

  it('rejects forged webhooks', async () => {
    const s = await paidStory();
    const { reference } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    const { raw } = provider.signedWebhook('success', (await payments.findByReference('fake', reference))!);
    await expect(service.handleWebhook('fake', raw, { 'x-fake-signature': 'ab'.repeat(32) })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service.handleWebhook('paystack', raw, {})).rejects.toBeInstanceOf(NotFoundError);
    expect(payments.purchases).toHaveLength(0);
  });

  it('does not unlock on a failed or mismatched charge', async () => {
    const s = await paidStory();
    const first = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    expect(await service.fakeComplete(first.reference, 'failed')).toBe('failed');

    const second = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    const p = (await payments.findByReference('fake', second.reference))!;
    const { raw, headers } = provider.signedWebhook('success', { ...p, amountMinor: 100n });
    expect(await service.handleWebhook('fake', raw, headers)).toBe('failed');
    expect(await entitlements.unlocked(me, s)).toBe(false);
    expect(ledgerRepo.entries).toEqual([]);
  });

  it('refuses checkouts that make no sense', async () => {
    const { story: free } = await writing.create(writer, { title: 'Free', segments: [{ body: 'x' }] });
    await writing.publish(writer, free.id);
    await expect(checkout.start(me, { kind: 'purchase', storyId: free.id })).rejects.toBeInstanceOf(ValidationError);
    const s = await paidStory();
    await expect(checkout.start(writer, { kind: 'purchase', storyId: s.id })).rejects.toBeInstanceOf(ValidationError);
    const { reference } = await checkout.start(me, { kind: 'purchase', storyId: s.id });
    await service.fakeComplete(reference, 'success');
    await expect(checkout.start(me, { kind: 'purchase', storyId: s.id })).rejects.toBeInstanceOf(ConflictError);
    await expect(service.result(actor(OTHER, 'reader'), reference)).rejects.toBeInstanceOf(NotFoundError);
    await expect(checkout.start(me, { kind: 'tip', creatorId: OTHER, amountMinor: 50_000n })).rejects.toBeInstanceOf(ValidationError);
    await expect(checkout.start(writer, { kind: 'tip', creatorId: WRITER, amountMinor: 50_000n })).rejects.toBeInstanceOf(ValidationError);
  });

  it('records tips and pays the writer', async () => {
    const s = await paidStory();
    const { reference } = await checkout.start(me, { kind: 'tip', creatorId: WRITER, storyId: s.id, amountMinor: 50_000n, message: ' Loved it ' });
    expect(await service.fakeComplete(reference, 'success')).toBe('fulfilled');
    expect(payments.tips).toEqual([expect.objectContaining({ creatorId: WRITER, amountMinor: 50_000n, message: 'Loved it' })]);
    // ₦500 tip: provider ₦7.50, platform ₦100, creator ₦392.50.
    expect(ledgerRepo.wallets.find((w) => w.ownerType === 'creator')!.pendingMinor).toBe(39_250n);
    ledgerIsConsistent();
  });

  it('keeps the ledger consistent over many random sales and replays', async () => {
    const s = await paidStory();
    const rand = rng(7);
    const refs: string[] = [];
    for (let i = 0; i < 40; i++) {
      const buyer = actor(`0193a1b2-0000-7000-8000-${String(100 + i).padStart(12, '0')}`, 'reader');
      const { reference } = await new CheckoutService(payments, stories, provider, env, {
        getById: async (id: string) => ({ id, email: 'x@example.test', role: id === WRITER ? 'creator' : 'reader', status: 'active', profile: { username: 'u', displayName: 'U' } }),
      } as unknown as UsersService, noLimits).start(buyer, i % 3 ? { kind: 'purchase', storyId: s.id } : { kind: 'tip', creatorId: WRITER, amountMinor: BigInt(10_000 + Math.floor(rand() * 5_000_000)) });
      refs.push(reference);
      const p = (await payments.findByReference('fake', reference))!;
      const hook = provider.signedWebhook(rand() < 0.2 ? 'failed' : 'success', p);
      await service.handleWebhook('fake', hook.raw, hook.headers);
      if (rand() < 0.5) await service.handleWebhook('fake', hook.raw, hook.headers);
    }
    ledgerIsConsistent();
    const paid = payments.rows.filter((r) => r.status === 'succeeded');
    const gross = paid.reduce((a, p) => a + p.amountMinor, 0n);
    const fees = paid.reduce((a, p) => a + (p.providerFeeMinor ?? 0n), 0n);
    const clearing = ledgerRepo.wallets.find((w) => w.ownerType === 'provider_clearing')!;
    expect(-clearing.availableMinor).toBe(gross - fees);
  });
});

describe('PaystackProvider', () => {
  const secret = 'sk_test_abc';
  const body = Buffer.from(
    JSON.stringify({ event: 'charge.success', data: { id: 99, reference: 'pods_1', status: 'success', amount: 20000, currency: 'NGN', fees: 300 } }),
  );
  const sign = (b: Buffer) => createHmac('sha512', secret).update(b).digest('hex');

  it('accepts correctly signed events and normalises them', () => {
    const r = new PaystackProvider(secret).verifyWebhook(body, { 'x-paystack-signature': sign(body) });
    expect(r).toEqual({
      ok: true,
      charge: expect.objectContaining({ eventId: 'charge.success:99', status: 'success', reference: 'pods_1', amountMinor: 20000n, feeMinor: 300n }),
    });
  });

  it('rejects bad signatures and ignores other events', () => {
    const p = new PaystackProvider(secret);
    expect(p.verifyWebhook(body, { 'x-paystack-signature': sign(Buffer.from('other')) })).toEqual({ ok: false });
    expect(p.verifyWebhook(body, {})).toEqual({ ok: false });
    const other = Buffer.from(JSON.stringify({ event: 'subscription.create', data: { reference: 'x' } }));
    expect(p.verifyWebhook(other, { 'x-paystack-signature': sign(other) })).toEqual({ ok: true, charge: null });
  });

  it('initialises a transaction and verifies one', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const http = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const data = url.endsWith('/transaction/initialize')
        ? { authorization_url: 'https://checkout.paystack.com/abc' }
        : { id: 5, reference: 'pods_1', status: 'success', amount: 20000, currency: 'NGN', fees: 300 };
      return new Response(JSON.stringify({ status: true, data }), { status: 200 });
    }) as unknown as typeof fetch;
    const p = new PaystackProvider(secret, 'https://api.paystack.test', http);
    const init = await p.initCheckout({ reference: 'pods_1', amountMinor: 20_000n, currency: 'NGN', email: 'a@b.c', callbackUrl: 'http://x/r', metadata: {} });
    expect(init.authorizationUrl).toBe('https://checkout.paystack.com/abc');
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ amount: 20000, reference: 'pods_1', email: 'a@b.c' });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${secret}`);
    expect(await p.fetchCharge('pods_1')).toMatchObject({ eventId: 'charge.success:5', status: 'success' });
  });
});
