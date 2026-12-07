import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { AdminReportQuery, ModerationActionCreate, type AdminReportList, type ModerationResult } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { toAdminReportListView } from '../../social/views/social.view';
import { AdminModerationService } from '../services/admin-moderation.service';

@Controller('admin')
@Auth('admin')
export class AdminModerationController {
  constructor(private readonly moderation: AdminModerationService) {}

  /** Open reports grouped by target, most reported first. */
  @Get('reports')
  async reports(@Query(new ZodPipe(AdminReportQuery)) q: AdminReportQuery): Promise<AdminReportList> {
    const page = await this.moderation.queue(q.status, q.cursor, q.limit);
    return toAdminReportListView(page.items, page.nextCursor);
  }

  /** Hide/restore a story, remove a comment, or dismiss the reports. Also used from the Stories list. */
  @Post('moderation-actions')
  act(@Body(new ZodPipe(ModerationActionCreate)) body: ModerationActionCreate, @CurrentActor() actor: Actor): Promise<ModerationResult> {
    return this.moderation.act(actor, body);
  }
}
