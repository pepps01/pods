import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ReportCreate, type ReportAck } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { ReportsService } from '../services/reports.service';

@Controller('reports')
@Auth()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @HttpCode(202)
  async create(@Body(new ZodPipe(ReportCreate)) body: ReportCreate, @CurrentActor() actor: Actor): Promise<ReportAck> {
    await this.reports.create(actor, body);
    return { received: true };
  }
}
