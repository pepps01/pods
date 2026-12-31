import type { MetadataRoute } from 'next';
import { publicApi } from '@/lib/api';
import { SITE_URL } from '@/lib/site';

// Refreshed hourly. If the API is down at build or refresh time, the static pages still list.
export const revalidate = 3600;

const MAX_PAGES = 40; // 40 pages x 50 stories: the newest 2,000 published stories

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/explore`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
  ];

  const creators = new Map<string, Date | undefined>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const list = await publicApi.feed.latest({ limit: 50, cursor }, { next: { revalidate: 3600 } } as RequestInit).catch(() => null);
    if (!list) break;
    for (const s of list.items) {
      if (s.slug) {
        entries.push({
          url: `${SITE_URL}/s/${s.slug}`,
          lastModified: s.publishedAt ? new Date(s.publishedAt) : now,
          changeFrequency: 'weekly',
          priority: 0.7,
        });
      }
      const last = creators.get(s.creator.username);
      const published = s.publishedAt ? new Date(s.publishedAt) : undefined;
      if (!last || (published && published > last)) creators.set(s.creator.username, published ?? last);
    }
    if (!list.nextCursor) break;
    cursor = list.nextCursor;
  }

  for (const [username, lastModified] of creators) {
    entries.push({ url: `${SITE_URL}/u/${username}`, lastModified: lastModified ?? now, changeFrequency: 'weekly', priority: 0.6 });
  }
  return entries;
}
