import { ApiError } from '@pods/api-client';
import type { ReaderStory } from '@pods/contracts';
import { startIndex } from '@pods/segmenter';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { publicApi, serverApi } from '@/lib/api';
import { getSessionUser } from '@/lib/session';
import { JsonLd } from '@/components/json-ld';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { Reader } from './reader';

export const dynamic = 'force-dynamic';
export const viewport: Viewport = { themeColor: '#0E0D0C' };

type Params = { params: Promise<{ slug: string }> };

const notFoundOn404 = (e: unknown): never => {
  if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
  throw e;
};

/** Public data for share cards: published stories only, the same for every visitor. */
const loadPublic = cache(async (slug: string): Promise<{ story: ReaderStory; teaser: string } | null> => {
  try {
    const story = await publicApi.reader.story(slug, { next: { revalidate: 60 } } as RequestInit);
    const first = await publicApi.reader.segments(story.id, { from: 0, limit: 1 }, { next: { revalidate: 60 } } as RequestInit);
    const opening = first.items[0];
    return { story, teaser: opening && !opening.locked ? opening.body : '' };
  } catch {
    return null;
  }
});

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadPublic(slug);
  if (!data) return { title: 'Story', robots: { index: false } };
  const { story, teaser } = data;
  const title = story.title || 'Untitled story';
  const description = clip(teaser.replace(/\s+/g, ' '), 180) || `A story by ${story.creator.displayName} on Pods`;
  const url = `/s/${story.slug ?? story.id}`;
  return {
    title: `${title} · ${story.creator.displayName}`,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      siteName: 'Pods',
      url,
      title,
      description,
      authors: [story.creator.displayName],
      publishedTime: story.publishedAt ?? undefined,
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function StoryReaderPage({ params }: Params) {
  const { slug } = await params;
  const user = await getSessionUser(`/s/${slug}`);
  const api = user ? await serverApi() : publicApi;
  const story = await api.reader.story(slug, { cache: 'no-store' }).catch(notFoundOn404);

  const startAt = startIndex(story.progress, story.segmentCount);
  // One page around the starting point, so the first segment renders with the HTML.
  const from = Math.max(0, startAt - 2);
  const [initial, creator] = await Promise.all([
    api.reader.segments(story.id, { from, limit: 20 }, { cache: 'no-store' }).catch(notFoundOn404),
    // Only for the Follow button; the reader still works if this fails.
    api.users.profile(story.creator.username, { cache: 'no-store' }).catch(() => null),
  ]);

  if (!initial.total) {
    return (
      <main className="fixed inset-0 flex items-center justify-center bg-night p-6 text-center text-white">
        <p>This story has no segments yet.</p>
      </main>
    );
  }
  const url = `${SITE_URL}/s/${story.slug ?? story.id}`;
  const teaser = initial.items.find((x) => !x.locked && 'body' in x)?.body ?? '';
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: story.title || 'Untitled story',
          description: teaser.replace(/\s+/g, ' ').slice(0, 180) || undefined,
          url,
          mainEntityOfPage: url,
          datePublished: story.publishedAt ?? undefined,
          author: { '@type': 'Person', name: story.creator.displayName, url: `${SITE_URL}/u/${story.creator.username}` },
          publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
        }}
      />
      <Reader
        key={story.id}
        story={story}
        initial={initial}
        initialFrom={from}
        startAt={startAt}
        signedIn={!!user}
        following={creator?.isFollowing ?? false}
      />
    </>
  );
}
