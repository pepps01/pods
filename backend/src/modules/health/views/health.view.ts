import { HealthResponse } from '@pods/contracts';
import type { HealthReport } from '../services/health.service';

const status = (up: boolean) => (up ? 'up' : 'down');

export const toHealthView = (r: HealthReport): HealthResponse =>
  HealthResponse.parse({
    status: r.database && r.redis && r.queue ? 'ok' : 'degraded',
    version: r.version,
    checks: { database: status(r.database), redis: status(r.redis), queue: status(r.queue) },
  });
