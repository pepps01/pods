import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { refreshTokens, type RefreshTokenRow } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { NewRefreshToken, RefreshTokenRecord } from '../models/session.model';
import type { RefreshTokensRepository } from './refresh-tokens.repository';

const toModel = (r: RefreshTokenRow): RefreshTokenRecord => ({
  id: r.id,
  userId: r.userId,
  familyId: r.familyId,
  expiresAt: r.expiresAt,
  revokedAt: r.revokedAt,
});

@Injectable()
export class DrizzleRefreshTokensRepository implements RefreshTokensRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async findByHash(tokenHash: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return row ? toModel(row) : null;
  }

  async create(input: NewRefreshToken, tx?: Tx) {
    const [row] = await executor(this.db, tx).insert(refreshTokens).values(input).returning();
    return toModel(row!);
  }

  async revoke(id: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    return rows.length === 1;
  }

  async revokeFamily(familyId: string, tx?: Tx) {
    await executor(this.db, tx)
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }

  async revokeAllForUser(userId: string, tx?: Tx) {
    await executor(this.db, tx)
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }
}
