import { uuidv7 } from 'uuidv7';
import type { NewRefreshToken, RefreshTokenRecord } from '../models/session.model';
import type { RefreshTokensRepository } from './refresh-tokens.repository';

export class InMemoryRefreshTokensRepository implements RefreshTokensRepository {
  readonly rows: (RefreshTokenRecord & { tokenHash: string })[] = [];

  async findByHash(tokenHash: string) {
    return this.rows.find((r) => r.tokenHash === tokenHash) ?? null;
  }

  async create(input: NewRefreshToken) {
    const row = { id: uuidv7(), ...input, revokedAt: null };
    this.rows.push(row);
    return row;
  }

  async revoke(id: string) {
    const row = this.rows.find((r) => r.id === id);
    if (!row || row.revokedAt) return false;
    row.revokedAt = new Date();
    return true;
  }

  async revokeFamily(familyId: string) {
    for (const r of this.rows) if (r.familyId === familyId && !r.revokedAt) r.revokedAt = new Date();
  }

  async revokeAllForUser(userId: string) {
    for (const r of this.rows) if (r.userId === userId && !r.revokedAt) r.revokedAt = new Date();
  }
}
