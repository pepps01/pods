import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { accountTokens } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { AccountTokenPurpose, NewAccountToken } from '../models/account.model';
import type { AccountTokensRepository } from './account-tokens.repository';

@Injectable()
export class DrizzleAccountTokensRepository implements AccountTokensRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(input: NewAccountToken, tx?: Tx) {
    await executor(this.db, tx).insert(accountTokens).values(input);
  }

  async consume(tokenHash: string, purpose: AccountTokenPurpose, now: Date, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .update(accountTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(accountTokens.tokenHash, tokenHash),
          eq(accountTokens.purpose, purpose),
          isNull(accountTokens.usedAt),
          gt(accountTokens.expiresAt, now),
        ),
      )
      .returning();
    return row
      ? { id: row.id, userId: row.userId, purpose: row.purpose, email: row.email, expiresAt: row.expiresAt, usedAt: row.usedAt }
      : null;
  }

  async voidAll(userId: string, purpose: AccountTokenPurpose, now: Date, tx?: Tx) {
    await executor(this.db, tx)
      .update(accountTokens)
      .set({ usedAt: now })
      .where(and(eq(accountTokens.userId, userId), eq(accountTokens.purpose, purpose), isNull(accountTokens.usedAt)));
  }
}
