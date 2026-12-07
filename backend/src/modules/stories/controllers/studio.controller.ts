import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { StoryListQuery, type StudioStoryDetail, type StudioStoryList } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { StoriesService } from '../services/stories.service';
import { toStudioStoryDetailView, toStudioStoryListView } from '../views/story.view';

/** The writer's own stories, including drafts. */
@Controller('studio/stories')
@Auth('creator', 'admin')
export class StudioController {
  constructor(private readonly service: StoriesService) {}

  @Get()
  async list(
    @Query(new ZodPipe(StoryListQuery)) q: StoryListQuery,
    @CurrentActor() actor: Actor,
  ): Promise<StudioStoryList> {
    return toStudioStoryListView(await this.service.listMine(actor, q));
  }

  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<StudioStoryDetail> {
    const { story, segments } = await this.service.getMine(actor, id);
    return toStudioStoryDetailView(story, segments);
  }
}
