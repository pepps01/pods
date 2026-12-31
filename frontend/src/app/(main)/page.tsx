import type { CategoryResponse, HealthResponse, LibraryItem, Ring, StoryCardList } from '@pods/contracts';
import Link from 'next/link';
import { BellIcon, PlusIcon, SearchIcon } from '@/components/icons';
import { StoryCard, StoryGrid } from '@/components/story-card';
import { UnreadBadge } from '@/components/unread-badge';
import { Wordmark } from '@/components/wordmark';
import { publicApi, serverApi } from '@/lib/api';
import { getSessionUser } from '@/lib/session';
import { SITE_DESCRIPTION } from '@/lib/site';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: { absolute: 'Pods · Read stories in segments' },
  description: SITE_DESCRIPTION,
  alternates: { canonical: '/' },
};

const FEEDS = [
  { key: 'following', label: 'Following' },
  { key: 'for-you', label: 'For you' },
  { key: 'trending', label: 'Trending' },
  { key: 'new', label: 'New' },
] as const;
type Feed = (typeof FEEDS)[number]['key'];

const EMPTY: Record<Feed, string> = {
  following: 'Follow writers to see their new stories here. Find some in Explore.',
  'for-you': 'You have read everything we would pick for you. Try Trending or Explore.',
  trending: 'Nothing is trending yet. Stories that people are reading show up here.',
  new: 'Published stories show up here. Writers can start one in the Studio.',
};

type HomeData = {
  signedIn: boolean;
  canWrite: boolean;
  health: HealthResponse | null;
  categories: CategoryResponse[];
  feed: StoryCardList | null;
  reading: LibraryItem[];
  rings: Ring[];
};

async function load(feed: Feed, cursor: string | undefined): Promise<HomeData> {
  const user = await getSessionUser('/');
  const api = user ? await serverApi() : publicApi;
  const q = { cursor, limit: 24 };
  const opts = { cache: 'no-store' } as const;
  const feedCall =
    feed === 'following'
      ? user
        ? api.feed.following(q, opts)
        : Promise.resolve(null)
      : feed === 'trending'
        ? api.feed.trending(q, opts)
        : feed === 'new'
          ? api.feed.latest(q, opts)
          : api.feed.forYou(q, opts);
  const [health, categories, list, reading, rings] = await Promise.allSettled([
    publicApi.health({ cache: 'no-store' }),
    publicApi.categories.list({ next: { revalidate: 300 } } as RequestInit),
    feedCall,
    user ? api.library({ tab: 'reading', limit: 8 }, opts) : Promise.resolve(null),
    user ? api.feed.rings(opts) : Promise.resolve(null),
  ]);
  return {
    signedIn: !!user,
    canWrite: user?.role === 'creator' || user?.role === 'admin',
    health: health.status === 'fulfilled' ? health.value : null,
    categories: categories.status === 'fulfilled' ? categories.value.items : [],
    feed: list.status === 'fulfilled' ? list.value : null,
    reading: reading.status === 'fulfilled' && reading.value ? reading.value.items : [],
    rings: rings.status === 'fulfilled' && rings.value ? rings.value.items : [],
  };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ feed?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const feed: Feed = FEEDS.some((f) => f.key === sp.feed) ? (sp.feed as Feed) : 'for-you';
  const { signedIn, canWrite, health, categories, feed: list, reading, rings } = await load(feed, sp.cursor);

  return (
    <div className="flex gap-8">
      <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 pt-4 lg:px-0 lg:pt-6">
        {/* Phone header */}
        <header className="flex items-center justify-between lg:hidden">
          <Wordmark />
          <div className="flex gap-1">
            <Link href="/explore" aria-label="Search" className="flex size-11 items-center justify-center text-ink">
              <SearchIcon />
            </Link>
            <Link href="/notifications" aria-label="Notifications" className="relative flex size-11 items-center justify-center text-ink">
              <BellIcon size={22} />
              <UnreadBadge enabled={signedIn} className="absolute right-0.5 top-1" />
            </Link>
          </div>
        </header>

        {/* Desktop search */}
        <form action="/explore" className="hidden lg:block">
          <label className="flex h-12 items-center gap-2.5 rounded-full border border-line bg-surface px-[18px]">
            <span className="text-muted">
              <SearchIcon size={20} />
            </span>
            <span className="sr-only">Search Pods</span>
            <input
              type="search"
              name="q"
              placeholder="Search stories, writers and topics"
              className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
            />
          </label>
        </form>

        {/* Story rings: writers you follow with new stories, after "New pod" for writers */}
        {(canWrite || rings.length > 0) && (
          <ul className="flex gap-4 overflow-x-auto pb-1" aria-label="New from writers you follow">
            {canWrite && (
              <li>
                <Link href="/studio/new" className="flex w-16 shrink-0 flex-col items-center gap-1.5 no-underline">
                  <span className="flex size-[62px] items-center justify-center rounded-full border-2 border-dashed border-line-strong text-ink">
                    <PlusIcon />
                  </span>
                  <span className="text-[11px] font-medium">New pod</span>
                </Link>
              </li>
            )}
            {rings.map((r) => (
              <li key={r.creator.id}>
                <Link
                  href={`/s/${r.story.slug ?? r.story.id}`}
                  aria-label={`${r.creator.displayName}${r.unseen ? `, ${r.newCount} new` : ''}`}
                  className="flex w-16 shrink-0 flex-col items-center gap-1.5 no-underline"
                >
                  <span className={`rounded-full p-[2.5px] ${r.unseen ? 'bg-ember' : 'bg-line-strong'}`}>
                    <span
                      className="flex size-[57px] items-center justify-center rounded-full border-[3px] border-ground text-[17px] font-black text-white"
                      style={{ background: r.story.coverColor }}
                    >
                      {r.creator.displayName.slice(0, 1).toUpperCase()}
                    </span>
                  </span>
                  <span className={`w-full truncate text-center text-[11px] ${r.unseen ? 'font-bold' : 'font-medium text-muted'}`}>
                    {r.creator.displayName.split(' ')[0]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {reading.length > 0 && (
          <section aria-labelledby="continue" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 id="continue" className="text-base font-bold">
                Continue reading
              </h2>
              <Link href="/library" className="text-[13px] font-bold text-ember-text">
                Library
              </Link>
            </div>
            <ul className="flex gap-3 overflow-x-auto pb-1">
              {reading.map((r) => (
                <li key={r.story.id} className="w-[132px] shrink-0">
                  <StoryCard story={r.story} progress={r.progress} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Stories" className="flex flex-col gap-4">
          <nav aria-label="Feed" className="flex flex-wrap gap-2">
            {FEEDS.map((f) => (
              <Link
                key={f.key}
                href={f.key === 'for-you' ? '/' : `/?feed=${f.key}`}
                aria-current={f.key === feed ? 'page' : undefined}
                scroll={false}
                className={`flex h-10 items-center rounded-full border px-[18px] text-sm font-semibold no-underline ${
                  f.key === feed ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
                }`}
              >
                {f.label}
              </Link>
            ))}
          </nav>
          {feed === 'following' && !signedIn ? (
            <div className="rounded-card border border-line bg-surface px-5 py-8 text-center">
              <p className="text-lg font-bold">Follow writers you love</p>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
                Sign in to see new stories from the writers you follow.
              </p>
              <Link
                href="/login?next=%2F%3Ffeed%3Dfollowing"
                className="mt-4 inline-flex h-11 items-center rounded-full bg-ink px-5 text-sm font-bold text-on-ink no-underline hover:text-on-ink"
              >
                Sign in
              </Link>
            </div>
          ) : list === null ? (
            <p className="rounded-card border border-line bg-surface px-5 py-8 text-center text-sm text-muted">
              Stories could not be loaded. Is the API running?
            </p>
          ) : list.items.length ? (
            <>
              <StoryGrid>
                {list.items.map((st) => (
                  <li key={st.id}>
                    <StoryCard story={st} />
                  </li>
                ))}
              </StoryGrid>
              {list.nextCursor && (
                <Link
                  href={`/?feed=${feed}&cursor=${encodeURIComponent(list.nextCursor)}`}
                  className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
                >
                  More stories
                </Link>
              )}
            </>
          ) : (
            <div className="rounded-card border border-line bg-surface px-5 py-8 text-center">
              <p className="text-lg font-bold">Nothing here yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">{EMPTY[feed]}</p>
            </div>
          )}
        </section>

        <section aria-labelledby="cats" className="flex flex-col gap-3">
          <h2 id="cats" className="text-base font-bold">
            Browse by category
          </h2>
          {categories.length ? (
            <ul className="flex flex-wrap gap-2">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/explore?category=${c.slug}`}
                    className="flex h-9 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold no-underline"
                  >
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Categories will appear once the API is running and seeded.</p>
          )}
        </section>
      </main>

      <aside className="hidden w-[300px] shrink-0 flex-col gap-5 pt-6 xl:flex">
        <section className="flex flex-col gap-2 rounded-card bg-ember-soft p-5">
          <h2 className="text-base font-bold">Pods is better on your phone</h2>
          <p className="text-[13px] leading-normal text-ember-deep">
            Swipe through stories, get notified when writers you follow post, and read offline.
          </p>
        </section>
        <ApiStatus health={health} />
      </aside>
    </div>
  );
}

/** Dev aid for M0: proves the web app reaches the API. */
function ApiStatus({ health }: { health: HealthResponse | null }) {
  const ok = health?.status === 'ok';
  return (
    <section className="flex flex-col gap-2 rounded-card border border-line bg-surface p-5 text-[13px]">
      <h2 className="text-base font-bold">API status</h2>
      {health ? (
        <>
          <p className={ok ? 'font-bold text-success' : 'font-bold text-ember-text'}>
            {ok ? 'All systems up' : 'Degraded'} · {health.version}
          </p>
          <ul className="text-muted">
            {Object.entries(health.checks).map(([k, v]) => (
              <li key={k}>
                {k}: {v}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="font-bold text-ember-text">API unreachable</p>
      )}
    </section>
  );
}
