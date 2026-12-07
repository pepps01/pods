import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AuthPlatformModule } from './auth/auth-platform.module';
import { ConfigModule } from './config/config.module';
import { loadEnv } from './config/env';
import { DbModule } from './db/db.module';
import { MailModule } from './mail/mail.module';
import { MqModule } from './mq/mq.module';
import { PaymentsPlatformModule } from './payments/payments.module';
import { PushModule } from './push/push.module';
import { RedisModule } from './redis/redis.module';
import { StorageModule } from './storage/storage.module';

const env = loadEnv();

/** Infrastructure shared by the API and the worker. */
@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: env.LOG_LEVEL,
        genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? crypto.randomUUID(),
        redact: ['req.headers.authorization', 'req.headers.cookie'],
        transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
      },
    }),
    ConfigModule,
    DbModule,
    RedisModule,
    MqModule,
    StorageModule,
    MailModule,
    PushModule,
    PaymentsPlatformModule,
    AuthPlatformModule,
  ],
})
export class PlatformModule {}
