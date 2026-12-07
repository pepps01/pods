import { Body, Controller, Delete, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import {
  ScheduleRequest,
  SegmentsReplace,
  StoryCreate,
  StoryUpdate,
  type SegmentsResponse,
  type StudioStory,
  type StudioStoryDetail,
} from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { StoriesService } from '../services/stories.service';
import { toSegmentsView, toStudioStoryDetailView, toStudioStoryView } from '../views/story.view';

/** Writing and publishing. Reading lives in the reading module (ReaderController). */
@Controller('stories')
@Auth('creator', 'admin')
export class StoriesController {
  constructor(private readonly service: StoriesService) {}

  @Post()
  async create(
    @Body(new ZodPipe(StoryCreate)) body: { title: string; segments: SegmentsReplace['segments'] },
    @CurrentActor() actor: Actor,
  ): Promise<StudioStoryDetail> {
    const { story, segments } = await this.service.create(actor, body);
    return toStudioStoryDetailView(story, segments);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(StoryUpdate)) body: StoryUpdate,
    @CurrentActor() actor: Actor,
  ): Promise<StudioStory> {
    const { pricing, ...rest } = body;
    return toStudioStoryView(
      await this.service.update(actor, id, {
        ...rest,
        pricing: pricing && {
          access: pricing.access,
          priceMinor: pricing.access === 'free' ? null : BigInt(pricing.priceMinor),
          freeSegments: pricing.access === 'preview' ? pricing.freeSegments : 0,
        },
      }),
    );
  }

  @Put(':id/segments')
  async replaceSegments(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(SegmentsReplace)) body: SegmentsReplace,
    @CurrentActor() actor: Actor,
  ): Promise<SegmentsResponse> {
    return toSegmentsView(await this.service.replaceSegments(actor, id, body.segments));
  }

  @Post(':id/publish')
  @HttpCode(200)
  async publish(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<StudioStory> {
    return toStudioStoryView(await this.service.publish(actor, id));
  }

  @Post(':id/schedule')
  @HttpCode(200)
  async schedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ScheduleRequest)) body: ScheduleRequest,
    @CurrentActor() actor: Actor,
  ): Promise<StudioStory> {
    return toStudioStoryView(await this.service.schedule(actor, id, new Date(body.at)));
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  async unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<StudioStory> {
    return toStudioStoryView(await this.service.unpublish(actor, id));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentActor() actor: Actor): Promise<void> {
    await this.service.delete(actor, id);
  }
}
