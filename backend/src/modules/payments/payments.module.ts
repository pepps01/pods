import { Module } from '@nestjs/common';
import { StoriesModule } from '../stories/stories.module';
import { UsersModule } from '../users/users.module';
import { CheckoutController, FakeCheckoutController } from './controllers/checkout.controller';
import { EarningsController } from './controllers/earnings.controller';
import { WebhooksController } from './controllers/webhooks.controller';
import { EARNINGS_REPOSITORY } from './repositories/earnings.repository';
import { DrizzleEarningsRepository } from './repositories/earnings.repository.drizzle';
import { LEDGER_REPOSITORY } from './repositories/ledger.repository';
import { DrizzleLedgerRepository } from './repositories/ledger.repository.drizzle';
import { PAYMENTS_REPOSITORY } from './repositories/payments.repository';
import { DrizzlePaymentsRepository } from './repositories/payments.repository.drizzle';
import { PAYOUTS_REPOSITORY } from './repositories/payouts.repository';
import { DrizzlePayoutsRepository } from './repositories/payouts.repository.drizzle';
import { CheckoutService } from './services/checkout.service';
import { ClearingService } from './services/clearing.service';
import { EarningsService } from './services/earnings.service';
import { EntitlementsService } from './services/entitlements.service';
import { LedgerService } from './services/ledger.service';
import { PaymentsService } from './services/payments.service';
import { PayoutAccountsService } from './services/payout-accounts.service';
import { ReconciliationService } from './services/reconciliation.service';
import { RefundsService } from './services/refunds.service';
import { WithdrawalsService } from './services/withdrawals.service';

/** Checkout, webhooks, purchases, tips and the ledger (M6); earnings, payouts and reconciliation (M7). */
@Module({
  imports: [StoriesModule, UsersModule],
  controllers: [CheckoutController, FakeCheckoutController, WebhooksController, EarningsController],
  providers: [
    CheckoutService,
    PaymentsService,
    LedgerService,
    EntitlementsService,
    EarningsService,
    PayoutAccountsService,
    WithdrawalsService,
    ClearingService,
    ReconciliationService,
    RefundsService,
    { provide: PAYMENTS_REPOSITORY, useClass: DrizzlePaymentsRepository },
    { provide: LEDGER_REPOSITORY, useClass: DrizzleLedgerRepository },
    { provide: PAYOUTS_REPOSITORY, useClass: DrizzlePayoutsRepository },
    { provide: EARNINGS_REPOSITORY, useClass: DrizzleEarningsRepository },
  ],
  exports: [
    EarningsService,
    EntitlementsService,
    LedgerService,
    PaymentsService,
    WithdrawalsService,
    ClearingService,
    ReconciliationService,
    RefundsService,
    PAYOUTS_REPOSITORY,
    EARNINGS_REPOSITORY,
  ],
})
export class PaymentsModule {}
