import { Controller, HttpCode, Param, Post, Req, type RawBodyRequest } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedError } from '../../../platform/http/app-error';
import { PaymentsService } from '../services/payments.service';

/**
 * Provider webhooks. Public, but every body is checked against the provider's signature
 * before anything happens. Answers 200 for replays and events we do not use, so the
 * provider stops retrying.
 */
@Controller('webhooks')
export class WebhooksController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':provider')
  @HttpCode(200)
  async receive(@Param('provider') provider: string, @Req() req: RawBodyRequest<FastifyRequest>): Promise<{ received: true }> {
    if (!req.rawBody) throw new UnauthorizedError('Missing body', 'invalid_signature');
    await this.payments.handleWebhook(provider, req.rawBody, req.headers);
    return { received: true };
  }
}
