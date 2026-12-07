import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Actor } from '../../../platform/auth/actor';
import { AppError, ValidationError } from '../../../platform/http/app-error';
import { PAYMENT_PROVIDER, PaymentProviderError, type PaymentProvider } from '../../../platform/payments/payment-provider.port';
import { RateLimiter } from '../../../platform/redis/rate-limiter';
import type { PayoutAccount } from '../models/payment.model';
import { PAYOUTS_REPOSITORY, type PayoutsRepository } from '../repositories/payouts.repository';

const BANKS_TTL_MS = 60 * 60_000;

/** Where creators get paid. Every account is checked with the bank (name verification) before it is saved. */
@Injectable()
export class PayoutAccountsService {
  private readonly log = new Logger(PayoutAccountsService.name);
  private banksCache: { at: number; items: { code: string; name: string }[] } | null = null;

  constructor(
    @Inject(PAYOUTS_REPOSITORY) private readonly payouts: PayoutsRepository,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly limiter: RateLimiter,
  ) {}

  async banks(now = Date.now()) {
    if (this.banksCache && now - this.banksCache.at < BANKS_TTL_MS) return this.banksCache.items;
    try {
      const items = [...(await this.provider.listBanks())].sort((a, b) => a.name.localeCompare(b.name));
      this.banksCache = { at: now, items };
      return items;
    } catch (e) {
      if (this.banksCache) return this.banksCache.items;
      throw this.unavailable(e);
    }
  }

  private unavailable(e: unknown) {
    this.log.warn(`payout provider call failed: ${e instanceof Error ? e.message : String(e)}`);
    return new AppError('provider_unavailable', 'We could not reach the bank service. Try again in a few minutes.', 503);
  }

  get(actor: Actor): Promise<PayoutAccount | null> {
    return this.payouts.findAccount(actor.id);
  }

  /** Looks the account up with the bank and returns the name on it, for the creator to confirm. */
  async resolve(actor: Actor, input: { bankCode: string; accountNumber: string }) {
    await this.limiter.consume(`payout-resolve:user:${actor.id}`, 20, 600, 'Too many account checks. Wait a few minutes and try again.');
    const bank = (await this.banks()).find((b) => b.code === input.bankCode);
    if (!bank) throw new ValidationError({ bankCode: ['Choose your bank from the list'] });
    let found: { accountName: string } | null;
    try {
      found = await this.provider.resolveAccount(input.accountNumber, input.bankCode);
    } catch (e) {
      if (e instanceof PaymentProviderError) throw this.unavailable(e);
      throw e;
    }
    if (!found) throw new ValidationError({ accountNumber: [`We could not find this account at ${bank.name}. Check the number and the bank.`] });
    return { accountName: found.accountName, bankName: bank.name };
  }

  /** Verifies the account again (never trusting a name sent by the client), then saves it. */
  async save(actor: Actor, input: { bankCode: string; accountNumber: string }): Promise<PayoutAccount> {
    const { accountName, bankName } = await this.resolve(actor, input);
    let recipientCode: string;
    try {
      ({ recipientCode } = await this.provider.createRecipient({ accountName, accountNumber: input.accountNumber, bankCode: input.bankCode, currency: 'NGN' }));
    } catch (e) {
      throw this.unavailable(e);
    }
    return this.payouts.saveAccount({
      creatorId: actor.id,
      provider: this.provider.name,
      bankCode: input.bankCode,
      bankName,
      accountLast4: input.accountNumber.slice(-4),
      accountName,
      recipientCode,
      verifiedAt: new Date(),
    });
  }
}
