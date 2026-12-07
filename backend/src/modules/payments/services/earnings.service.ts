import { Inject, Injectable } from '@nestjs/common';
import { MIN_WITHDRAWAL_MINOR } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { ENV, type Env } from '../../../platform/config/config.module';
import { decodeKeyset, encodeKeyset } from '../../../platform/http/cursor';
import { EARNINGS_REPOSITORY, type EarningsRepository } from '../repositories/earnings.repository';
import { PAYOUTS_REPOSITORY, type PayoutsRepository } from '../repositories/payouts.repository';
import { LedgerService } from './ledger.service';

const CURRENCY = 'NGN';
const PAGE = 30;

export interface EarningsSummaryModel {
  currency: string;
  availableMinor: bigint;
  pendingMinor: bigint;
  inTransitMinor: bigint;
  lifetimeMinor: bigint;
  withdrawnMinor: bigint;
  nextRelease: { amountMinor: bigint; at: Date } | null;
  minWithdrawalMinor: bigint;
  platformFeeBps: number;
  pendingDays: number;
}

/** The creator's earnings dashboard. Reads only; balances come from the ledger. */
@Injectable()
export class EarningsService {
  constructor(
    @Inject(EARNINGS_REPOSITORY) private readonly earnings: EarningsRepository,
    @Inject(PAYOUTS_REPOSITORY) private readonly payouts: PayoutsRepository,
    @Inject(ENV) private readonly env: Env,
    private readonly ledger: LedgerService,
  ) {}

  async summary(actor: Actor): Promise<EarningsSummaryModel> {
    const wallet = await this.ledger.wallet({ type: 'creator', id: actor.id }, CURRENCY);
    const [lifetime, nextRelease, inFlight, withdrawn] = wallet
      ? await Promise.all([
          this.earnings.lifetime(wallet.id),
          this.earnings.nextRelease(wallet.id),
          this.payouts.inFlight(actor.id),
          this.payouts.sumPaid(actor.id),
        ])
      : [0n, null, [], 0n];
    return {
      currency: CURRENCY,
      availableMinor: wallet?.availableMinor ?? 0n,
      pendingMinor: wallet?.pendingMinor ?? 0n,
      inTransitMinor: inFlight.reduce((a, w) => a + w.amountMinor, 0n),
      lifetimeMinor: lifetime,
      withdrawnMinor: withdrawn,
      nextRelease,
      minWithdrawalMinor: MIN_WITHDRAWAL_MINOR,
      platformFeeBps: this.env.PLATFORM_FEE_BPS,
      pendingDays: this.env.EARNINGS_PENDING_DAYS,
    };
  }

  async stories(actor: Actor) {
    const wallet = await this.ledger.wallet({ type: 'creator', id: actor.id }, CURRENCY);
    return wallet ? this.earnings.storyEarnings(wallet.id, 100) : [];
  }

  async statement(actor: Actor, cursor: string | undefined) {
    const wallet = await this.ledger.wallet({ type: 'creator', id: actor.id }, CURRENCY);
    if (!wallet) return { items: [], nextCursor: null };
    const rows = await this.earnings.statement(wallet.id, decodeKeyset(cursor), PAGE + 1);
    const items = rows.slice(0, PAGE);
    const last = items.at(-1);
    return { items, nextCursor: rows.length > PAGE && last ? encodeKeyset(last.createdAt, last.id) : null };
  }
}
