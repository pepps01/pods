import { Controller, Get, Res } from '@nestjs/common';
import type { HealthResponse } from '@pods/contracts';
import type { FastifyReply } from 'fastify';
import { HealthService } from '../services/health.service';
import { toHealthView } from '../views/health.view';

@Controller('health')
export class HealthController {
  constructor(private readonly service: HealthService) {}

  /** Load balancer target: 200 when every dependency is up, 503 when degraded. */
  @Get()
  async get(@Res({ passthrough: true }) reply: FastifyReply): Promise<HealthResponse> {
    const view = toHealthView(await this.service.check());
    void reply.status(view.status === 'ok' ? 200 : 503);
    return view;
  }
}
