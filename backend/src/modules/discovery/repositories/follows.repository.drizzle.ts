import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import { follows } from '../../../db/schema';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { FollowsRepository } from './follows.repository';

@Injectable()
export class DrizzleFollowsRepository implements FollowsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async follow(followerId: string, creatorId: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .insert(follows)
      .values({ followerId, creatorId })
      .onConflictDoNothing()
      .returning({ creatorId: follows.creatorId });
    return rows.length > 0;
  }

  async unfollow(followerId: string, creatorId: string, tx?: Tx) {
    const rows = await executor(this.db, tx)
      .delete(follows)
      .where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId)))
      .returning({ creatorId: follows.creatorId });
    return rows.length > 0;
  }

  async isFollowing(followerId: string, creatorId: string, tx?: Tx) {
    const [row] = await executor(this.db, tx)
      .select({ creatorId: follows.creatorId })
      .from(follows)
      .where(and(eq(follows.followerId, followerId), eq(follows.creatorId, creatorId)))
      .limit(1);
    return !!row;
  }

  async followerCount(creatorId: string, tx?: Tx) {
    const [row] = await executor(this.db, tx).select({ n: count() }).from(follows).where(eq(follows.creatorId, creatorId));
    return row?.n ?? 0;
  }
}
