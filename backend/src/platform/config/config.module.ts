import { Global, Module } from '@nestjs/common';
import { loadEnv, type Env } from './env';

export const ENV = Symbol('Env');

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: (): Env => loadEnv() }],
  exports: [ENV],
})
export class ConfigModule {}

export type { Env };
