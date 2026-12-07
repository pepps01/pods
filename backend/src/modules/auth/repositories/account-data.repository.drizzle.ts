import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import type { Tx } from '../../../platform/db/tx';
import type { AccountExport } from '../models/account.model';
import type { AccountDataRepository } from './account-data.repository';

@Injectable()
export class DrizzleAccountDataRepository implements AccountDataRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async exportFor(userId: string, tx?: Tx): Promise<AccountExport> {
    const db = executor(this.db, tx);
    const q = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows;
    const [account] = await q(sql`
      select u.id, u.email, u.role, u.status, u.email_verified_at as "emailVerifiedAt", u.created_at as "createdAt",
             p.username, p.display_name as "displayName", p.bio, p.interests, p.avatar_media_id as "avatarMediaId"
      from users u join user_profiles p on p.user_id = u.id where u.id = ${userId}`);
    return {
      exportedAt: new Date().toISOString(),
      account,
      stories: await q(sql`
        select s.id, s.title, s.slug, s.status, s.access, s.price_minor::text as "priceMinor", s.published_at as "publishedAt",
               s.created_at as "createdAt",
               coalesce((select json_agg(json_build_object('position', g.position, 'body', g.body, 'linkUrl', g.link_url) order by g.position)
                         from story_segments g where g.story_id = s.id), '[]') as segments
        from stories s where s.creator_id = ${userId} and s.deleted_at is null order by s.created_at`),
      comments: await q(sql`select id, story_id as "storyId", parent_id as "parentId", body, created_at as "createdAt" from comments where user_id = ${userId} order by created_at`),
      likes: await q(sql`select story_id as "storyId", created_at as "createdAt" from likes where user_id = ${userId}`),
      bookmarks: await q(sql`select story_id as "storyId", created_at as "createdAt" from bookmarks where user_id = ${userId}`),
      following: await q(sql`select p.username, f.created_at as "createdAt" from follows f join user_profiles p on p.user_id = f.creator_id where f.follower_id = ${userId}`),
      readingHistory: await q(sql`select story_id as "storyId", position, completed_at as "completedAt", last_read_at as "lastReadAt" from reading_history where user_id = ${userId}`),
      payments: await q(sql`select reference, kind, status, amount_minor::text as "amountMinor", currency, story_id as "storyId", created_at as "createdAt", paid_at as "paidAt" from payments where user_id = ${userId} order by created_at`),
      withdrawals: await q(sql`select id, amount_minor::text as "amountMinor", currency, status, created_at as "createdAt", paid_at as "paidAt" from withdrawals where creator_id = ${userId} order by created_at`),
      reports: await q(sql`select target_type as "targetType", target_id as "targetId", reason, status, created_at as "createdAt" from reports where reporter_id = ${userId}`),
    };
  }

  async purge(userId: string, at: Date, tx?: Tx): Promise<void> {
    const db = executor(this.db, tx);
    await db.execute(sql`update stories set deleted_at = ${at}, status = 'draft' where creator_id = ${userId} and deleted_at is null`);
    await db.execute(sql`delete from follows where follower_id = ${userId} or creator_id = ${userId}`);
    await db.execute(sql`delete from likes where user_id = ${userId}`);
    await db.execute(sql`delete from bookmarks where user_id = ${userId}`);
    await db.execute(sql`delete from reading_history where user_id = ${userId}`);
    await db.execute(sql`delete from notifications where user_id = ${userId}`);
    await db.execute(sql`delete from push_tokens where user_id = ${userId}`);
    await db.execute(sql`delete from payout_accounts where creator_id = ${userId}`);
    await db.execute(sql`update comments set deleted_at = coalesce(deleted_at, ${at}), deleted_by = coalesce(deleted_by, ${userId}) where user_id = ${userId}`);
    await db.execute(sql`update analytics_events set user_id = null where user_id = ${userId}`);
  }
}
