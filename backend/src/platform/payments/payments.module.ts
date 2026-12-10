import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { DisabledProvider } from './disabled.provider';
import { FakeProvider } from './fake.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.port';
import { PaystackProvider } from './paystack.provider';

function createProvider(env: Env): PaymentProvider {
  switch (env.PAYMENT_PROVIDER) {
    case 'paystack':
      return new PaystackProvider(env.PAYSTACK_SECRET_KEY!, env.PAYSTACK_BASE_URL);
    case 'fake':
      return new FakeProvider(env.WEB_ORIGIN);
    case 'none':
      return new DisabledProvider();
  }
}

@Global()
@Module({
  providers: [{ provide: PAYMENT_PROVIDER, inject: [ENV], useFactory: createProvider }],
  exports: [PAYMENT_PROVIDER],
})
export class PaymentsPlatformModule {}
