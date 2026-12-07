import { z } from 'zod';

export const DependencyStatus = z.enum(['up', 'down']);

export const HealthResponse = z.object({
  status: z.enum(['ok', 'degraded']),
  version: z.string(),
  checks: z.object({
    database: DependencyStatus,
    redis: DependencyStatus,
    queue: DependencyStatus,
  }),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
