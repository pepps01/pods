import { Body, Controller, Get, HttpCode, Put, Query } from '@nestjs/common';
import { LibraryQuery, ReadingProgressUpdate, type LibraryList } from '@pods/contracts';
import type { Actor } from '../../../platform/auth/actor';
import { Auth, CurrentActor } from '../../../platform/auth/auth.guard';
import { ZodPipe } from '../../../platform/http/zod.pipe';
import { ReaderService } from '../services/reader.service';
import { toLibraryView } from '../views/reader.view';

/** Saved reading positions and the reader's history. */
@Controller()
@Auth()
export class ProgressController {
  constructor(private readonly reader: ReaderService) {}

  /** Clients send this debounced (about every 2 s) and when the reader closes. */
  @Put('reading-progress')
  @HttpCode(204)
  async save(
    @Body(new ZodPipe(ReadingProgressUpdate)) body: ReadingProgressUpdate,
    @CurrentActor() actor: Actor,
  ): Promise<void> {
    await this.reader.saveProgress(actor, body.storyId, body.segmentId);
  }

  /** `reading` = unfinished stories (Continue reading); `history` = everything read. `saved` = bookmarks. */
  @Get('me/library')
  async library(@Query(new ZodPipe(LibraryQuery)) q: LibraryQuery, @CurrentActor() actor: Actor): Promise<LibraryList> {
    const page =
      q.tab === 'saved' ? await this.reader.saved(actor, q.cursor, q.limit) : await this.reader.library(actor, q.tab === 'reading', q.cursor, q.limit);
    return toLibraryView(page);
  }
}
