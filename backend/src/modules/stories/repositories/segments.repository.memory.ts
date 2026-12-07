import { uuidv7 } from 'uuidv7';
import type { Segment, SegmentDraft } from '../models/segment.model';
import type { SegmentsRepository } from './segments.repository';

export class InMemorySegmentsRepository implements SegmentsRepository {
  private items: Segment[] = [];

  async listByStory(storyId: string) {
    return this.items.filter((s) => s.storyId === storyId).sort((a, b) => a.position - b.position);
  }

  async replaceAll(storyId: string, drafts: SegmentDraft[]) {
    const others = this.items.filter((s) => s.storyId !== storyId);
    const next = drafts.map((d, position) => ({
      id: d.id ?? uuidv7(),
      storyId,
      position,
      body: d.body,
      linkUrl: d.linkUrl ?? null,
      mediaId: d.mediaId ?? null,
      charCount: d.body.length,
    }));
    this.items = [...others, ...next];
    return next;
  }
}
