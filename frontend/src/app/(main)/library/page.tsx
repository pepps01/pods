import { LibraryTab } from '@pods/contracts';
import Link from 'next/link';
import { StoryCard, StoryGrid } from '@/components/story-card';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Library', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'reading', label: 'Reading', empty: 'Stories you have started and not finished show up here.' },
  { key: 'saved', label: 'Saved', empty: 'Tap the bookmark in the reader to save a story for later.' },
  { key: 'history', label: 'History', empty: 'Everything you read shows up here, newest first.' },
] as const;

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; cursor?: string }>;
}) {
  const sp = await searchParams;
  const tab = LibraryTab.catch('reading').parse(sp.tab);
  await requireUser(`/library?tab=${tab}`);
  const page = await (await serverApi()).library({ tab, cursor: sp.cursor, limit: 24 }, { cache: 'no-store' });
  const current = TABS.find((t) => t.key === tab)!;

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <h1 className="text-3xl font-black tracking-[-0.02em]">Library</h1>
      <nav aria-label="Library" className="flex gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/library?tab=${t.key}`}
            aria-current={t.key === tab ? 'page' : undefined}
            className={`flex h-10 items-center rounded-full border px-[18px] text-sm font-semibold no-underline ${
              t.key === tab ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {page.items.length ? (
        <StoryGrid>
          {page.items.map((r) => (
            <li key={r.story.id}>
              <StoryCard story={r.story} progress={r.progress} />
            </li>
          ))}
        </StoryGrid>
      ) : (
        <p className="rounded-card border border-line bg-surface px-5 py-8 text-center text-sm text-muted">{current.empty}</p>
      )}
      {page.nextCursor && (
        <Link
          href={`/library?tab=${tab}&cursor=${encodeURIComponent(page.nextCursor)}`}
          className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
        >
          Older
        </Link>
      )}
    </main>
  );
}
