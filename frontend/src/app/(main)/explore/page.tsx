import { ApiError } from '@pods/api-client';
import { SearchType, type CreatorCard, type StoryCard as Card } from '@pods/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SearchIcon } from '@/components/icons';
import { StoryCard, StoryGrid } from '@/components/story-card';
import { publicApi } from '@/lib/api';

export const metadata = { title: 'Explore' };
export const dynamic = 'force-dynamic';

type SP = { q?: string; type?: string; category?: string; cursor?: string };

const TYPES = [
  { key: 'stories', label: 'Stories' },
  { key: 'creators', label: 'Writers' },
  { key: 'tags', label: 'Tags' },
] as const;

const qsOf = (p: Record<string, string | undefined>) =>
  '?' + new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => !!e[1])).toString();

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = sp.q?.trim() ?? '';
  return (
    <main className="flex flex-col gap-6 px-4 py-6 lg:px-0">
      <h1 className="text-3xl font-black tracking-[-0.02em]">Explore</h1>
      <form action="/explore" role="search">
        <label className="flex h-12 items-center gap-2.5 rounded-full border border-line bg-surface px-[18px]">
          <span className="text-muted">
            <SearchIcon size={20} />
          </span>
          <span className="sr-only">Search Pods</span>
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder="Search stories, writers and tags"
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
        </label>
        {sp.type && <input type="hidden" name="type" value={sp.type} />}
      </form>
      {q ? <Results q={q} sp={sp} /> : sp.category ? <CategoryStories slug={sp.category} cursor={sp.cursor} /> : <Discover />}
    </main>
  );
}

async function Results({ q, sp }: { q: string; sp: SP }) {
  const type = SearchType.catch('stories').parse(sp.type);
  const res = await publicApi.search({ q, type, cursor: sp.cursor, limit: 24 }, { cache: 'no-store' });
  const empty = !res.stories.length && !res.creators.length && !res.tags.length;
  return (
    <section className="flex flex-col gap-4" aria-label="Search results">
      <nav aria-label="Result type" className="flex gap-2">
        {TYPES.map((t) => (
          <Link
            key={t.key}
            href={`/explore${qsOf({ q, type: t.key === 'stories' ? undefined : t.key })}`}
            aria-current={t.key === type ? 'page' : undefined}
            className={`flex h-10 items-center rounded-full border px-[18px] text-sm font-semibold no-underline ${
              t.key === type ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {empty ? (
        <p className="rounded-card border border-line bg-surface px-5 py-8 text-center text-sm text-muted">
          Nothing found for “{q}”. Try fewer or different words.
        </p>
      ) : type === 'stories' ? (
        <Grid items={res.stories} />
      ) : type === 'creators' ? (
        <Writers items={res.creators} />
      ) : (
        <ul className="flex flex-wrap gap-2">
          {res.tags.map((t) => (
            <li key={t.name}>
              <Link
                href={`/explore${qsOf({ q: t.name })}`}
                className="flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-semibold no-underline"
              >
                #{t.name} <span className="text-muted">{t.storyCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {res.nextCursor && (
        <Link
          href={`/explore${qsOf({ q, type: sp.type, cursor: res.nextCursor })}`}
          className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
        >
          More results
        </Link>
      )}
    </section>
  );
}

async function CategoryStories({ slug, cursor }: { slug: string; cursor?: string }) {
  const [list, cats] = await Promise.all([
    publicApi.categoryStories(slug, { cursor, limit: 24 }, { cache: 'no-store' }).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    publicApi.categories.list({ next: { revalidate: 300 } } as RequestInit).catch(() => ({ items: [] })),
  ]);
  const name = cats.items.find((c) => c.slug === slug)?.name ?? slug;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="cat-h">
      <div className="flex items-baseline justify-between">
        <h2 id="cat-h" className="text-xl font-black">
          {name}
        </h2>
        <Link href="/explore" className="text-[13px] font-bold text-ember-text">
          All of Explore
        </Link>
      </div>
      {list.items.length ? (
        <Grid items={list.items} />
      ) : (
        <p className="rounded-card border border-line bg-surface px-5 py-8 text-center text-sm text-muted">No stories in {name} yet.</p>
      )}
      {list.nextCursor && (
        <Link
          href={`/explore${qsOf({ category: slug, cursor: list.nextCursor })}`}
          className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
        >
          Older stories
        </Link>
      )}
    </section>
  );
}

async function Discover() {
  const ex = await publicApi.explore({ cache: 'no-store' });
  return (
    <>
      {ex.categories.length > 0 && (
        <Section title="Categories">
          <ul className="flex flex-wrap gap-2">
            {ex.categories.map((c) => (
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
        </Section>
      )}
      {ex.featuredStories.length > 0 && (
        <Section title="Featured">
          <Row items={ex.featuredStories} />
        </Section>
      )}
      {ex.featuredCreators.length > 0 && (
        <Section title="Writers to follow">
          <Writers items={ex.featuredCreators} />
        </Section>
      )}
      {ex.collections.map((c) => (
        <Section key={c.id} title={c.title} sub={c.description}>
          <Row items={c.stories} />
        </Section>
      ))}
      <Section title="Trending">
        {ex.trending.length ? <Grid items={ex.trending} /> : <p className="text-sm text-muted">Nothing is trending yet.</p>}
      </Section>
    </>
  );
}

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-base font-bold">{title}</h2>
        {sub && <p className="text-[13px] text-muted">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

function Grid({ items }: { items: Card[] }) {
  return (
    <StoryGrid>
      {items.map((s) => (
        <li key={s.id}>
          <StoryCard story={s} />
        </li>
      ))}
    </StoryGrid>
  );
}

function Row({ items }: { items: Card[] }) {
  return (
    <ul className="flex gap-3 overflow-x-auto pb-1">
      {items.map((s) => (
        <li key={s.id} className="w-[148px] shrink-0">
          <StoryCard story={s} />
        </li>
      ))}
    </ul>
  );
}

function Writers({ items }: { items: CreatorCard[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            href={`/u/${c.username}`}
            className="flex items-center gap-3 rounded-tile border border-line bg-surface p-3 text-ink no-underline"
          >
            <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#2F5D50] font-bold text-white">
              {c.displayName.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-bold">{c.displayName}</span>
              <span className="block truncate text-[12px] text-muted">
                @{c.username} · {c.storyCount} stories · {c.followerCount} followers
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
