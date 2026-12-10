import { AppError } from '../http/app-error';
import type { PaymentProvider, ProviderCharge, ProviderTransfer, WebhookResult } from './payment-provider.port';

export class PaymentsDisabledError extends AppError {
  constructor() {
    super('payments_disabled', 'Payments are not available yet. Please check back later.', 503);
  }
}

/**
 * PAYMENT_PROVIDER=none: the site runs with tips, paid stories and payouts switched off,
 * for a deployment that has no provider account yet. Anything that would move money is
 * refused with a clear message; lookups report "no record" so background jobs stay quiet.
 */
export class DisabledProvider implements PaymentProvider {
  readonly name = 'none';

  async initCheckout(): Promise<{ authorizationUrl: string }> {
    throw new PaymentsDisabledError();
  }

  verifyWebhook(): WebhookResult {
    return { ok: false };
  }

  async fetchCharge(): Promise<ProviderCharge | null> {
    return null;
  }

  async listBanks(): Promise<{ code: string; name: string }[]> {
    throw new PaymentsDisabledError();
  }

  async resolveAccount(): Promise<{ accountName: string } | null> {
    throw new PaymentsDisabledError();
  }

  async createRecipient(): Promise<{ recipientCode: string }> {
    throw new PaymentsDisabledError();
  }

  async initTransfer(): Promise<ProviderTransfer> {
    throw new PaymentsDisabledError();
  }

  async fetchTransfer(): Promise<ProviderTransfer | null> {
    return null;
  }

  async refund(): Promise<{ status: 'pending' | 'processed' }> {
    throw new PaymentsDisabledError();
  }
}
