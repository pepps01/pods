import { StoryStatus } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { ModerateAction } from '../moderate-action';
import { Badge, Card, formatDate, PageHeader } from '../ui';

export const metadata = { title: 'Stories' };
export const dynamic = 'force-dynamic';

type Search = { q?: string; status?: string; cursor?: string };

const TONE = { draft: 'neutral', scheduled: 'warn', published: 'ok', hidden: 'bad' } as const;

export default async function AdminStoriesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const status = StoryStatus.safeParse(sp.status).success ? (sp.status as StoryStatus) : undefined;
  const page = await (await serverApi()).admin.stories(
    { q: sp.q, status, cursor: sp.cursor, limit: 25 },
    { cache: 'no-store' },
  );
  const link = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, status: sp.status, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/admin/stories?${s}` : '/admin/stories';
  };

  return (
    <>
      <PageHeader title="Stories" sub="Every story, including drafts. Hiding asks for a reason, which the writer sees." />

      <form action="/admin/stories" className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-[240px] flex-1 items-center rounded-full border border-line bg-surface px-4">
          <span className="sr-only">Search by title or @username</span>
          <input
            name="q"
            type="search"
            defaultValue={sp.q}
            placeholder="Search by title or @username"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </label>
        <label className="flex h-10 items-center rounded-full border border-line bg-surface px-3 text-sm">
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={sp.status ?? ''} className="bg-transparent outline-none">
            <option value="">Any status</option>
            <option value="draft">Drafts</option>
            <option value="scheduled">Scheduled</option>
            <option value="published">Published</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
        <button type="submit" className="h-10 rounded-full bg-ink px-5 text-sm font-bold text-white">
          Search
        </button>
      </form>

      <Card className="overflow-hidden">
        {page.items.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">No stories match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-line bg-ground/60 text-[12px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Story</th>
                  <th className="px-3 py-2.5 font-semibold">Creator</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Segments</th>
                  <th className="px-3 py-2.5 font-semibold">Updated</th>
                  <th className="px-5 py-2.5 font-semibold"><span className="sr-only">Moderation</span></th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((s) => (
                  <tr key={s.id} className="border-b border-[#EFEDE9] last:border-0">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3">
                        <span aria-hidden="true" className="h-9 w-7 shrink-0 rounded-md" style={{ background: s.coverColor }} />
                        <span className="flex min-w-0 flex-col">
                          <a
                            href={`/s/${s.slug ?? s.id}`}
                            target="_blank"
                            rel="noopener"
                            className={`font-semibold ${s.title ? '' : 'italic text-muted'}`}
                          >
                            {s.title || 'Untitled'}
                          </a>
                          <span className="text-[12px] text-muted">
                            {[s.category?.name, ...s.tags.map((t) => `#${t}`)].filter(Boolean).join(' · ') || '—'}
                          </span>
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="block font-semibold">{s.creator.displayName}</span>
                      <span className="block text-[12px] text-muted">@{s.creator.username}</span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={TONE[s.status]}>{s.status}</Badge>
                      {s.status === 'scheduled' && s.scheduledAt && (
                        <span className="mt-1 block text-[12px] text-muted">{formatDate(s.scheduledAt)}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 tabular-nums">{s.segmentCount}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted">{formatDate(s.updatedAt)}</td>
                    <td className="w-[260px] px-5 py-3">
                      {s.status === 'hidden' ? (
                        <ModerateAction targetType="story" targetId={s.id} action="restore" />
                      ) : s.status === 'published' ? (
                        <ModerateAction targetType="story" targetId={s.id} action="hide" />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-4 flex gap-4">
        {sp.cursor && (
          <Link href={link({ cursor: undefined })} className="text-sm font-bold">
            First page
          </Link>
        )}
        {page.nextCursor && (
          <Link href={link({ cursor: page.nextCursor })} className="text-sm font-bold text-ember-text">
            Next page
          </Link>
        )}
      </div>
    </>
  );
}
