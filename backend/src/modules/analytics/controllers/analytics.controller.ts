import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { AnalyticsBatch, type StoryStats } from '@pods/contracts';
import type { FastifyRequest } from 'fastify';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor, MaybeActor, OptionalAuth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { AnalyticsService } from '../services/analytics.service';
import { toStoryStatsView } from '../views/analytics.view';

@Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Batched reader events. Anonymous readers too; always answers 202 quickly. */
  @Post('analytics/events')
  @OptionalAuth()
  @HttpCode(202)
  async events(
    @MaybeActor() actor: Actor | null,
    @Body(new ZodPipe(AnalyticsBatch)) body: AnalyticsBatch,
    @Req() req: FastifyRequest,
  ): Promise<{ accepted: number }> {
    return { accepted: await this.analytics.ingest(actor, body.anonId, body.events, req.ip) };
  }

  @Get('studio/stories/:id/stats')
  @Auth('creator', 'admin')
  async stats(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<StoryStats> {
    return toStoryStatsView(await this.analytics.storyStats(actor, id));
  }
}
