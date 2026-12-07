import { Controller, Get, Query } from '@nestjs/common';
import { AdminStoryListQuery, type AdminStoryList } from '@pods/contracts';
import { Auth } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { StoriesService } from '../../stories/services/stories.service';
import { toAdminStoryListView } from '../../stories/views/story.view';

/** Story list. Hide/restore goes through POST admin/moderation-actions. */
@Controller('admin/stories')
@Auth('admin')
export class AdminStoriesController {
  constructor(private readonly stories: StoriesService) {}

  @Get()
  async list(@Query(new ZodPipe(AdminStoryListQuery)) q: AdminStoryListQuery): Promise<AdminStoryList> {
    return toAdminStoryListView(await this.stories.listForAdmin(q));
  }
}
