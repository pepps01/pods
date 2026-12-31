import { StoryStatus } from '@pods/contracts';
import Link from 'next/link';
import { PlusIcon } from '@/components/icons';
import { serverApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { CreatorGate, StatusBadge } from './studio-ui';

export const metadata = { title: 'Studio', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const TABS: { label: string; status?: StoryStatus }[] = [
  { label: 'All' },
  { label: 'Drafts', status: 'draft' },
  { label: 'Scheduled', status: 'scheduled' },
  { label: 'Published', status: 'published' },
];

export default async function StudioPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; cursor?: string }>;
}) {
  const sp = await searchParams;
  const user = await requireUser('/studio');
  if (user.role === 'reader') return <CreatorGate />;

  const status = StoryStatus.safeParse(sp.status).success ? (sp.status as StoryStatus) : undefined;
  const page = await (await serverApi()).studio.stories({ status, cursor: sp.cursor, limit: 20 }, { cache: 'no-store' });
  const href = (s?: StoryStatus, cursor?: string) => {
    const p = new URLSearchParams();
    if (s) p.set('status', s);
    if (cursor) p.set('cursor', cursor);
    const q = p.toString();
    return q ? `/studio?${q}` : '/studio';
  };

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl font-black tracking-[-0.02em]">Studio</h1>
          <p className="text-sm text-muted">Your stories and drafts.</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link
          href="/studio/earnings"
          className="flex h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-bold text-ink no-underline hover:text-ink"
        >
          Earnings
        </Link>
        <Link
          href="/studio/new"
          className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-bold text-on-ink no-underline hover:text-on-ink"
        >
          <PlusIcon size={18} />
          Write a story
        </Link>
        </div>
      </div>

      <nav aria-label="Filter stories" className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => {
          const active = t.status === status;
          return (
            <Link
              key={t.label}
              href={href(t.status)}
              aria-current={active ? 'page' : undefined}
              className={`flex h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold no-underline ${
                active ? 'bg-ink text-on-ink hover:text-on-ink' : 'border border-line bg-surface text-body'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      {page.items.length === 0 ? (
        <section className="flex flex-col items-start gap-3 rounded-card border border-line bg-surface p-6">
          <p className="text-[15px] text-body">
            {status ? 'Nothing here yet.' : 'You have not written anything yet. Paste a story and Pods splits it into segments for you.'}
          </p>
          {!status && (
            <Link href="/studio/new" className="text-sm font-bold text-ember-text">
              Write your first story
            </Link>
          )}
        </section>
      ) : (
        <ul className="flex flex-col gap-2">
          {page.items.map((s) => (
            <li key={s.id}>
              <Link
                href={`/studio/${s.id}`}
                className="flex items-center gap-4 rounded-[18px] border border-line bg-surface p-3 pr-5 no-underline hover:border-line-strong hover:text-ink"
              >
                <span
                  aria-hidden="true"
                  className="flex h-16 w-12 shrink-0 items-end rounded-tile p-1.5 text-[9px] font-bold leading-tight text-white"
                  style={{ background: s.coverColor }}
                >
                  <span className="line-clamp-3">{s.title}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={`truncate font-bold ${s.title ? '' : 'italic text-muted'}`}>{s.title || 'Untitled'}</span>
                    <StatusBadge status={s.status} />
                  </span>
                  <span className="text-[13px] text-muted">
                    {s.segmentCount} {s.segmentCount === 1 ? 'segment' : 'segments'}
                    {s.category && ` · ${s.category.name}`}
                    {' · '}
                    {s.status === 'scheduled' && s.scheduledAt
                      ? `Goes live ${formatDateTime(s.scheduledAt)}`
                      : s.status === 'published' && s.publishedAt
                        ? `Published ${formatDateTime(s.publishedAt)}`
                        : `Edited ${formatDateTime(s.updatedAt)}`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-4">
        {sp.cursor && (
          <Link href={href(status)} className="text-sm font-bold">
            First page
          </Link>
        )}
        {page.nextCursor && (
          <Link href={href(status, page.nextCursor)} className="text-sm font-bold text-ember-text">
            Older stories
          </Link>
        )}
      </div>
    </main>
  );
}
