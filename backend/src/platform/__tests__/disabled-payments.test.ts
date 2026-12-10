import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env';
import { DisabledProvider, PaymentsDisabledError } from '../payments/disabled.provider';

describe('PAYMENT_PROVIDER=none', () => {
  const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(32), RUN_WORKER_IN_API: 'true' };

  it('is accepted in production without any provider key', () => {
    const env = loadEnv({ ...base, NODE_ENV: 'production', PAYMENT_PROVIDER: 'none' });
    expect(env.PAYMENT_PROVIDER).toBe('none');
  });

  it('refuses anything that moves money with a 503', async () => {
    const p = new DisabledProvider();
    const checkout = p.initCheckout();
    await expect(checkout).rejects.toBeInstanceOf(PaymentsDisabledError);
    await expect(checkout).rejects.toMatchObject({ status: 503, code: 'payments_disabled' });
    await expect(p.listBanks()).rejects.toBeInstanceOf(PaymentsDisabledError);
    await expect(p.initTransfer()).rejects.toBeInstanceOf(PaymentsDisabledError);
    await expect(p.refund()).rejects.toBeInstanceOf(PaymentsDisabledError);
  });

  it('rejects every webhook and reports no records, so background jobs stay quiet', async () => {
    const p = new DisabledProvider();
    expect(p.verifyWebhook()).toEqual({ ok: false });
    expect(await p.fetchCharge()).toBeNull();
    expect(await p.fetchTransfer()).toBeNull();
  });
});
