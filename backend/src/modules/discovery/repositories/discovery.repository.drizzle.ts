import { Inject, Injectable } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import { DB, executor, type Db } from '../../../platform/db/db.module';
import { escapeLike } from '../../../platform/db/like';
import type { Tx } from '../../../platform/db/tx';
import type {
  CreatorSummary,
  IdPage,
  KeysetPage,
  ProfileRecord,
  RecentFollowedStory,
  TagCount,
} from '../models/discovery.model';
import type { DiscoveryRepository } from './discovery.repository';

/** Published, not deleted, by an active writer. Needs `stories s` joined with `users u`. */
const LIVE = sql`s.status = 'published' and s.deleted_at is null and u.status = 'active' and u.deleted_at is null`;
const FROM_LIVE = sql`from stories s join users u on u.id = s.creator_id`;
/** Trending decays with a two-day half-life-ish time constant. */
const DECAY_SECONDS = 172_800;

/** Raw rows carry timestamps as strings (the driver's type parsers); models want Dates. */
const toDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));

const list = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);
const keyset = (p: KeysetPage): SQL => (p.after ? sql`and (s.published_at, s.id) < (${p.after.at}::timestamptz, ${p.after.id}::uuid)` : sql``);

const CREATOR_COLUMNS = sql`
  u.id, p.username, p.display_name as "displayName", p.bio,
  (select count(*) from follows f where f.creator_id = u.id)::int as "followerCount",
  (select count(*) from stories s2 where s2.creator_id = u.id and s2.status = 'published' and s2.deleted_at is null)::int as "storyCount"`;

@Injectable()
export class DrizzleDiscoveryRepository implements DiscoveryRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  private async rows<T>(query: SQL, tx?: Tx): Promise<T[]> {
    const res = await executor(this.db, tx).execute(query);
    return res.rows as T[];
  }

  private async idPage(where: SQL, join: SQL, page: KeysetPage, tx?: Tx): Promise<IdPage> {
    const rows = await this.rows<{ id: string; publishedAt: Date }>(
      sql`select s.id, s.published_at as "publishedAt" ${FROM_LIVE} ${join}
          where ${LIVE} and ${where} ${keyset(page)}
          order by s.published_at desc, s.id desc limit ${page.limit}`,
      tx,
    );
    return { rows: rows.map((r) => ({ id: r.id, publishedAt: toDate(r.publishedAt) })) };
  }

  async findProfile(by: { username: string } | { id: string }, tx?: Tx): Promise<ProfileRecord | null> {
    const match = 'username' in by ? sql`p.username = ${by.username.toLowerCase()}` : sql`u.id = ${by.id}`;
    const [row] = await this.rows<ProfileRecord>(
      sql`select ${CREATOR_COLUMNS}, u.role, u.created_at as "createdAt", p.avatar_media_id as "avatarMediaId",
            (select count(*) from follows f where f.follower_id = u.id)::int as "followingCount"
          from users u join user_profiles p on p.user_id = u.id
          where ${match} and u.status = 'active' and u.deleted_at is null limit 1`,
      tx,
    );
    return row ? { ...row, createdAt: toDate(row.createdAt) } : null;
  }

  async creators(ids: string[], tx?: Tx): Promise<CreatorSummary[]> {
    if (!ids.length) return [];
    const rows = await this.rows<CreatorSummary>(
      sql`select ${CREATOR_COLUMNS} from users u join user_profiles p on p.user_id = u.id
          where u.id in (${list(ids)}) and u.status = 'active' and u.deleted_at is null`,
      tx,
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  }

  followingStories(userId: string, page: KeysetPage, tx?: Tx) {
    return this.idPage(sql`true`, sql`join follows f on f.creator_id = s.creator_id and f.follower_id = ${userId}`, page, tx);
  }

  creatorStories(creatorId: string, page: KeysetPage, tx?: Tx) {
    return this.idPage(sql`s.creator_id = ${creatorId}`, sql``, page, tx);
  }

  async categoryStories(slug: string, page: KeysetPage, tx?: Tx): Promise<IdPage | null> {
    const [cat] = await this.rows<{ id: string }>(sql`select id from categories where slug = ${slug} limit 1`, tx);
    if (!cat) return null;
    return this.idPage(sql`true`, sql`join story_categories sc on sc.story_id = s.id and sc.category_id = ${cat.id}`, page, tx);
  }

  async trendingStories(offset: number, limit: number, tx?: Tx): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      sql`select s.id ${FROM_LIVE} left join trending_scores ts on ts.story_id = s.id
          where ${LIVE} and (ts.score is not null or s.published_at > now() - interval '30 days')
          order by coalesce(ts.score, 0) desc, s.reads_count desc, s.published_at desc, s.id desc
          offset ${offset} limit ${limit}`,
      tx,
    );
    return rows.map((r) => r.id);
  }

  async forYouStories(userId: string, offset: number, limit: number, tx?: Tx): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      sql`with prefs as (
            select sc.category_id, count(*) as w from reading_history rh
            join story_categories sc on sc.story_id = rh.story_id
            where rh.user_id = ${userId} group by sc.category_id
          )
          select s.id ${FROM_LIVE}
          left join trending_scores ts on ts.story_id = s.id
          left join story_categories sc on sc.story_id = s.id
          left join prefs pr on pr.category_id = sc.category_id
          left join follows f on f.creator_id = s.creator_id and f.follower_id = ${userId}
          where ${LIVE} and s.creator_id <> ${userId}
            and not exists (select 1 from reading_history r where r.user_id = ${userId} and r.story_id = s.id)
          order by (coalesce(ts.score, 0) + 2 * ln(1 + coalesce(pr.w, 0)) + case when f.creator_id is null then 0 else 1 end) desc,
                   s.published_at desc, s.id desc
          offset ${offset} limit ${limit}`,
      tx,
    );
    return rows.map((r) => r.id);
  }

  async searchStories(tsquery: string, offset: number, limit: number, tx?: Tx): Promise<string[]> {
    const rows = await this.rows<{ id: string }>(
      sql`select s.id ${FROM_LIVE}, to_tsquery('simple', ${tsquery}) q
          where ${LIVE} and s.search @@ q
          order by ts_rank(s.search, q) desc, s.reads_count desc, s.published_at desc
          offset ${offset} limit ${limit}`,
      tx,
    );
    return rows.map((r) => r.id);
  }

  async searchCreators(text: string, offset: number, limit: number, tx?: Tx): Promise<CreatorSummary[]> {
    const like = `%${escapeLike(text.toLowerCase())}%`;
    return this.rows<CreatorSummary>(
      sql`select * from (
            select ${CREATOR_COLUMNS}, u.role from users u join user_profiles p on p.user_id = u.id
            where u.status = 'active' and u.deleted_at is null
              and (p.username like ${like} or lower(p.display_name) like ${like})
          ) c where c.role = 'creator' or c."storyCount" > 0
          order by c."followerCount" desc, c.username
          offset ${offset} limit ${limit}`,
      tx,
    );
  }

  async searchTags(prefix: string, limit: number, tx?: Tx): Promise<TagCount[]> {
    const like = `${escapeLike(prefix.toLowerCase())}%`;
    return this.rows<TagCount>(
      sql`select t.name, count(*)::int as "storyCount"
          from tags t join story_tags st on st.tag_id = t.id
          join stories s on s.id = st.story_id join users u on u.id = s.creator_id
          where t.name like ${like} and ${LIVE}
          group by t.name order by count(*) desc, t.name limit ${limit}`,
      tx,
    );
  }

  async recentFromFollowed(userId: string, since: Date, tx?: Tx): Promise<RecentFollowedStory[]> {
    const rows = await this.rows<RecentFollowedStory>(
      sql`select s.id as "storyId", s.creator_id as "creatorId", s.published_at as "publishedAt",
                 (r.story_id is not null) as seen
          ${FROM_LIVE}
          join follows f on f.creator_id = s.creator_id and f.follower_id = ${userId}
          left join reading_history r on r.story_id = s.id and r.user_id = ${userId}
          where ${LIVE} and s.published_at > ${since}
          order by s.published_at desc limit 500`,
      tx,
    );
    return rows.map((r) => ({ ...r, publishedAt: toDate(r.publishedAt) }));
  }

  async recomputeTrending(now: Date, tx?: Tx): Promise<number> {
    const db = executor(this.db, tx);
    await db.execute(sql`delete from trending_scores`);
    const res = await db.execute(
      sql`insert into trending_scores (story_id, score, computed_at)
          select r.story_id,
                 sum(exp(-extract(epoch from (${now}::timestamptz - r.started_at)) / ${DECAY_SECONDS}))
                 + 0.5 * sum(case when r.completed_at is not null
                                  then exp(-extract(epoch from (${now}::timestamptz - r.completed_at)) / ${DECAY_SECONDS})
                                  else 0 end),
                 ${now}
          from reading_history r
          join stories s on s.id = r.story_id join users u on u.id = s.creator_id
          where ${LIVE} and r.started_at > ${now}::timestamptz - interval '7 days'
          group by r.story_id`,
    );
    return res.rowCount ?? 0;
  }
}
