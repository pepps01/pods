import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

try {
  process.loadEnvFile('.env');
} catch {
  /* env comes from the environment in AWS */
}

/** Second entry point: queue consumers and scheduled jobs, no HTTP server. */
async function bootstrap() {
  const { WorkerModule } = await import('./worker.module');
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.get(Logger).log('worker ready');
}

void bootstrap();
