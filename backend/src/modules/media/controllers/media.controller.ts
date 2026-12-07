import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { type MediaItem, type MediaUpload, MediaUploadRequest } from '@pods/contracts';
import type { FastifyReply } from 'fastify';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { MediaService } from '../services/media.service';
import { toMediaItemView, toMediaUploadView } from '../views/media.view';

@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @Post('uploads')
  @Auth()
  async upload(@CurrentActor() actor: Actor, @Body(new ZodPipe(MediaUploadRequest)) body: MediaUploadRequest): Promise<MediaUpload> {
    return toMediaUploadView(await this.media.createUpload(actor, body));
  }

  @Post(':id/complete')
  @Auth()
  @HttpCode(200)
  async complete(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string): Promise<MediaItem> {
    return toMediaItemView(await this.media.complete(actor, id));
  }

  /** Stable image URL for avatars and covers. Media never changes, so it caches for a long time. */
  @Get(':id')
  async show(@Param('id', ParseUUIDPipe) id: string, @Res() reply: FastifyReply): Promise<void> {
    const url = await this.media.publicUrl(id);
    void reply.header('Cache-Control', 'public, max-age=86400, immutable').redirect(url, 302);
  }
}
