import { uuidv7 } from 'uuidv7';
import type { HistoryFilter, ProgressWrite, ReadingRecord } from '../models/reading.model';
import type { ReadingRepository } from './reading.repository';

const key = (r: { lastReadAt: Date; id: string }) => `${r.lastReadAt.toISOString()}|${r.id}`;

/** In-memory fake for service tests. */
export class InMemoryReadingRepository implements ReadingRepository {
  readonly rows: ReadingRecord[] = [];

  async find(userId: string, storyId: string) {
    return this.rows.find((r) => r.userId === userId && r.storyId === storyId) ?? null;
  }

  async upsert(w: ProgressWrite) {
    const existing = await this.find(w.userId, w.storyId);
    if (existing) {
      Object.assign(existing, {
        segmentId: w.segmentId,
        position: w.position,
        lastReadAt: w.at,
        completedAt: existing.completedAt ?? (w.finished ? w.at : null),
      });
      return { record: { ...existing }, created: false };
    }
    const row: ReadingRecord = {
      id: uuidv7(),
      userId: w.userId,
      storyId: w.storyId,
      segmentId: w.segmentId,
      position: w.position,
      completedAt: w.finished ? w.at : null,
      startedAt: w.at,
      lastReadAt: w.at,
    };
    this.rows.push(row);
    return { record: { ...row }, created: true };
  }

  async list(f: HistoryFilter) {
    return this.rows
      .filter((r) => r.userId === f.userId)
      .filter((r) => !f.unfinishedOnly || !r.completedAt)
      .filter((r) => !f.after || key(r) < key(f.after))
      .sort((a, b) => (key(a) < key(b) ? 1 : -1))
      .slice(0, f.limit);
  }
}
