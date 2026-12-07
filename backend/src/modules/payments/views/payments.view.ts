import { CheckoutResponse, PaymentResult } from '@pods/contracts';
import type { PaymentView } from '../services/payments.service';

export const toCheckoutView = (c: { reference: string; authorizationUrl: string }): CheckoutResponse => CheckoutResponse.parse(c);

export const toPaymentResultView = (v: PaymentView): PaymentResult =>
  PaymentResult.parse({
    reference: v.payment.reference,
    kind: v.payment.kind,
    status: v.payment.status,
    amountMinor: v.payment.amountMinor.toString(),
    currency: v.payment.currency,
    story: v.story,
    creator: v.creator,
  });
