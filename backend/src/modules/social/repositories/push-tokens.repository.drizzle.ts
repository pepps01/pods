import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { pushTokens } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { PushPlatform } from '../models/push.model';
import type { PushTokensRepository } from './push-tokens.repository';

/** Phones per person are few; the newest ten get pushes. */
const MAX_DEVICES = 10;

@Injectable()
export class DrizzlePushTokensRepository implements PushTokensRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async upsert(userId: string, token: string, platform: PushPlatform, now: Date, tx?: Tx) {
    await executor(this.db, tx)
      .insert(pushTokens)
      .values({ userId, token, platform, lastSeenAt: now })
      .onConflictDoUpdate({ target: pushTokens.token, set: { userId, platform, lastSeenAt: now } });
  }

  async remove(userId: string, token: string, tx?: Tx) {
    await executor(this.db, tx).delete(pushTokens).where(and(eq(pushTokens.userId, userId), eq(pushTokens.token, token)));
  }

  async removeTokens(tokens: string[], tx?: Tx) {
    if (tokens.length) await executor(this.db, tx).delete(pushTokens).where(inArray(pushTokens.token, tokens));
  }

  async forUser(userId: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .select({ token: pushTokens.token })
      .from(pushTokens)
      .where(eq(pushTokens.userId, userId))
      .orderBy(desc(pushTokens.lastSeenAt))
      .limit(MAX_DEVICES);
    return rows.map((r) => r.token);
  }
}
