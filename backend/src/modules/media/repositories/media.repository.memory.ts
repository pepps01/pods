import type { Media, NewMedia } from '../models/media.model';
import type { MediaRepository } from './media.repository';

export class InMemoryMediaRepository implements MediaRepository {
  readonly rows = new Map<string, Media>();

  async create(input: NewMedia) {
    const m: Media = { ...input, status: 'pending', createdAt: new Date() };
    this.rows.set(m.id, m);
    return m;
  }

  async findById(id: string) {
    return this.rows.get(id) ?? null;
  }

  async findMany(ids: string[]) {
    return ids.flatMap((id) => (this.rows.has(id) ? [this.rows.get(id)!] : []));
  }

  async markReady(id: string) {
    const m = this.rows.get(id);
    if (m) m.status = 'ready';
  }
}
