import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

try {
  process.loadEnvFile('.env');
} catch {
  /* in AWS, env comes from the task definition / Secrets Manager */
}

async function bootstrap() {
  // Imported after the env file is loaded, because module setup reads the env.
  const { AppModule } = await import('./app.module');
  const { ErrorFilter } = await import('./platform/http/error.filter');
  const { loadEnv } = await import('./platform/config/env');
  const { registerSecurityHeaders } = await import('./platform/http/security-headers');
  const env = loadEnv();

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ trustProxy: true }),
    // rawBody: payment webhooks are verified against the exact bytes received.
    { bufferLogs: true, rawBody: true },
  );
  app.useLogger(app.get(Logger));
  const { default: cookie } = await import('@fastify/cookie');
  await app.register(cookie as never);
  registerSecurityHeaders(app.getHttpAdapter().getInstance(), { hsts: env.NODE_ENV === 'production' });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ErrorFilter());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');

  if (env.RUN_WORKER_IN_API) {
    const { WorkerModule } = await import('./worker.module');
    const worker = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
    worker.useLogger(worker.get(Logger));
    worker.enableShutdownHooks();
    worker.get(Logger).log('worker running inside the API process (RUN_WORKER_IN_API=true)');
  }
}

void bootstrap();
