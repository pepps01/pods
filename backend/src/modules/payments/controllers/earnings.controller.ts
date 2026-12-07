import { Body, Controller, Get, Post, Put, Query } from '@nestjs/common';
import {
  CursorQuery,
  PayoutAccountInput,
  WithdrawalCreate,
  type BankList,
  type EarningsSummary,
  type EarningsTransactionList,
  type PayoutAccountResponse,
  type ResolvedAccount,
  type StoryEarningsList,
  type Withdrawal,
  type WithdrawalList,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { EarningsService } from '../services/earnings.service';
import { PayoutAccountsService } from '../services/payout-accounts.service';
import { WithdrawalsService } from '../services/withdrawals.service';
import {
  toBanksView,
  toEarningsSummaryView,
  toPayoutAccountView,
  toResolvedView,
  toStatementView,
  toStoryEarningsView,
  toWithdrawalListView,
  toWithdrawalView,
} from '../views/earnings.view';

/** The creator's money: earnings, statement, bank account and withdrawals. */
@Controller('studio')
@Auth('creator', 'admin')
export class EarningsController {
  constructor(
    private readonly earnings: EarningsService,
    private readonly accounts: PayoutAccountsService,
    private readonly withdrawals: WithdrawalsService,
  ) {}

  @Get('earnings/summary')
  async summary(@CurrentActor() actor: Actor): Promise<EarningsSummary> {
    return toEarningsSummaryView(await this.earnings.summary(actor));
  }

  @Get('earnings/stories')
  async stories(@CurrentActor() actor: Actor): Promise<StoryEarningsList> {
    return toStoryEarningsView(await this.earnings.stories(actor));
  }

  @Get('transactions')
  async transactions(@Query(new ZodPipe(CursorQuery)) q: CursorQuery, @CurrentActor() actor: Actor): Promise<EarningsTransactionList> {
    return toStatementView(await this.earnings.statement(actor, q.cursor));
  }

  @Get('banks')
  async banks(): Promise<BankList> {
    return toBanksView(await this.accounts.banks());
  }

  @Get('payout-account')
  async account(@CurrentActor() actor: Actor): Promise<PayoutAccountResponse> {
    return toPayoutAccountView(await this.accounts.get(actor));
  }

  /** Name verification: shows whose account it is before the creator saves it. */
  @Post('payout-account/resolve')
  async resolve(@Body(new ZodPipe(PayoutAccountInput)) body: PayoutAccountInput, @CurrentActor() actor: Actor): Promise<ResolvedAccount> {
    return toResolvedView(await this.accounts.resolve(actor, body));
  }

  @Put('payout-account')
  async save(@Body(new ZodPipe(PayoutAccountInput)) body: PayoutAccountInput, @CurrentActor() actor: Actor): Promise<PayoutAccountResponse> {
    return toPayoutAccountView(await this.accounts.save(actor, body));
  }

  @Post('withdrawals')
  async withdraw(@Body(new ZodPipe(WithdrawalCreate)) body: WithdrawalCreate, @CurrentActor() actor: Actor): Promise<Withdrawal> {
    return toWithdrawalView(await this.withdrawals.request(actor, BigInt(body.amountMinor)));
  }

  @Get('withdrawals')
  async list(@Query(new ZodPipe(CursorQuery)) q: CursorQuery, @CurrentActor() actor: Actor): Promise<WithdrawalList> {
    return toWithdrawalListView(await this.withdrawals.list(actor, q.cursor));
  }
}
