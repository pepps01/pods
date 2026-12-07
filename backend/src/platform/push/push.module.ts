import { Global, Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { ExpoPush } from './expo.push';
import { LogPush } from './log.push';
import { PUSH, type PushPort } from './push.port';

const createPush = (env: Env): PushPort => (env.PUSH_DRIVER === 'expo' ? new ExpoPush(env.EXPO_ACCESS_TOKEN) : new LogPush());

@Global()
@Module({
  providers: [{ provide: PUSH, inject: [ENV], useFactory: createPush }],
  exports: [PUSH],
})
export class PushModule {}
