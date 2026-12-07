import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CheckoutCreate, FakeCheckoutOutcome, type CheckoutResponse, type PaymentResult } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { CheckoutService } from '../services/checkout.service';
import { PaymentsService } from '../services/payments.service';
import { toCheckoutView, toPaymentResultView } from '../views/payments.view';

@Controller()
@Auth()
export class CheckoutController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly payments: PaymentsService,
  ) {}

  /** Starts a story unlock or a tip; the client opens `authorizationUrl`. */
  @Post('checkout')
  async start(@Body(new ZodPipe(CheckoutCreate)) body: CheckoutCreate, @CurrentActor() actor: Actor): Promise<CheckoutResponse> {
    const input = body.kind === 'purchase' ? body : { ...body, amountMinor: BigInt(body.amountMinor) };
    return toCheckoutView(await this.checkout.start(actor, input));
  }

  /** Called when the payer comes back from checkout; verifies with the provider if needed. */
  @Get('payments/:reference')
  async result(@Param('reference') reference: string, @CurrentActor() actor: Actor): Promise<PaymentResult> {
    return toPaymentResultView(await this.payments.result(actor, reference));
  }
}

/**
 * Development only (PAYMENT_PROVIDER=fake): the test checkout page. Like a provider's
 * hosted page it needs no Pods session (the app opens it in the system browser); the
 * unguessable payment reference is the key.
 */
@Controller('payments/fake')
export class FakeCheckoutController {
  constructor(private readonly payments: PaymentsService) {}

  @Get(':reference')
  async show(@Param('reference') reference: string): Promise<PaymentResult> {
    return toPaymentResultView(await this.payments.fakeCheckout(reference));
  }

  @Post(':reference/complete')
  @HttpCode(204)
  async complete(@Param('reference') reference: string, @Body(new ZodPipe(FakeCheckoutOutcome)) body: FakeCheckoutOutcome): Promise<void> {
    await this.payments.fakeComplete(reference, body.outcome);
  }
}
