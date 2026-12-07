import { uuidv7 } from 'uuidv7';
import type { AccountToken, AccountTokenPurpose, NewAccountToken } from '../models/account.model';
import type { AccountTokensRepository } from './account-tokens.repository';

export class InMemoryAccountTokensRepository implements AccountTokensRepository {
  readonly rows: (AccountToken & { tokenHash: string })[] = [];

  async create(input: NewAccountToken) {
    this.rows.push({ ...input, id: uuidv7(), usedAt: null });
  }

  async consume(tokenHash: string, purpose: AccountTokenPurpose, now: Date) {
    const row = this.rows.find((r) => r.tokenHash === tokenHash && r.purpose === purpose && !r.usedAt && r.expiresAt > now);
    if (!row) return null;
    row.usedAt = now;
    return { ...row };
  }

  async voidAll(userId: string, purpose: AccountTokenPurpose, now: Date) {
    for (const r of this.rows) if (r.userId === userId && r.purpose === purpose && !r.usedAt) r.usedAt = now;
  }
}
