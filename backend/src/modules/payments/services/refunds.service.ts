import { Inject, Injectable, Logger } from '@nestjs/common';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../platform/db/tx';
import { ConflictError, NotFoundError } from '../../../platform/http/app-error';
import { MqService } from '../../../platform/mq/mq.service';
import { PAYMENT_PROVIDER, type PaymentProvider } from '../../../platform/payments/payment-provider.port';
import { clearingLines, type Payment, refundLines } from '../models/payment.model';
import { LEDGER_REPOSITORY, type LedgerRepository } from '../repositories/ledger.repository';
import { PAYMENTS_REPOSITORY, type PaymentsRepository } from '../repositories/payments.repository';
import { LedgerService } from './ledger.service';

export interface RefundOutcome {
  payment: Payment;
  creatorShareMinor: bigint;
  providerStatus: 'pending' | 'processed';
}

/**
 * Admin refunds (M9). One transaction: the sale is reversed in the ledger, the purchase stops
 * unlocking the story, the payment is marked refunded, then the provider is asked to refund.
 * If the provider refuses, nothing is changed.
 */
@Injectable()
export class RefundsService {
  private readonly log = new Logger(RefundsService.name);

  constructor(
    @Inject(PAYMENTS_REPOSITORY) private readonly payments: PaymentsRepository,
    @Inject(LEDGER_REPOSITORY) private readonly entries: LedgerRepository,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWork,
    private readonly ledger: LedgerService,
    private readonly mq: MqService,
  ) {}

  async refund(paymentId: string, reason: string, now = new Date()): Promise<RefundOutcome> {
    const outcome = await this.uow.run(async (tx) => {
      const p = await this.payments.lockById(paymentId, tx);
      if (!p) throw new NotFoundError('payment');
      if (p.status === 'refunded') throw new ConflictError('already_refunded', 'This payment was already refunded');
      if (p.status !== 'succeeded') throw new ConflictError('not_paid', 'Only paid payments can be refunded');

      const sale = await this.entries.entriesByRef(p.kind, p.id, tx);
      const creatorWallet = await this.ledger.lockCreatorWallet(p.creatorId, p.currency, tx);
      const credit = sale.find((e) => e.walletId === creatorWallet.id && e.direction === 'credit');
      const creatorShare = credit?.amountMinor ?? 0n;
      const received = sale.filter((e) => e.direction === 'debit').reduce((a, e) => a + e.amountMinor, 0n);
      const platformShare = received - creatorShare;
      const providerFee = p.amountMinor - received;

      // Release a still-pending share first, so the clearing job never moves it later.
      if (credit && credit.bucket === 'pending') {
        const cleared = (await this.entries.entriesByRef('clearing', credit.id, tx)).some((e) => e.direction === 'debit');
        if (!cleared) await this.ledger.post(clearingLines(p.creatorId, creatorShare), { type: 'clearing', id: credit.id }, p.currency, tx);
      }
      const wallet = await this.ledger.lockCreatorWallet(p.creatorId, p.currency, tx);
      if (wallet.availableMinor < creatorShare) {
        throw new ConflictError(
          'creator_balance_spent',
          "The writer has already withdrawn this money, so it can't be taken back automatically. Refund it from the provider dashboard and settle it with the writer.",
        );
      }
      await this.ledger.post(refundLines(p.creatorId, creatorShare, platformShare, providerFee), { type: 'refund', id: p.id }, p.currency, tx);
      await this.payments.setStatus(p.id, 'refunded', { refund: { reason, at: now.toISOString() } }, tx);
      if (p.kind === 'purchase') await this.payments.refundPurchase(p.id, now, tx);

      const providerResult = await this.provider.refund(p.reference, p.amountMinor);
      return { payment: { ...p, status: 'refunded' as const }, creatorShareMinor: creatorShare, providerStatus: providerResult.status };
    });
    if (!this.mq.publish('payment.refunded', { paymentId, creatorId: outcome.payment.creatorId, amountMinor: outcome.payment.amountMinor.toString() })) {
      this.log.warn(`payment.refunded for ${paymentId} not sent: broker unavailable`);
    }
    return outcome;
  }
}
