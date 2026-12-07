import { REPORT_REASON_LABELS, ReportStatus, type AdminReportGroup } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { ModerateAction } from '../moderate-action';
import { Badge, Card, formatDate, PageHeader } from '../ui';

export const metadata = { title: 'Reports' };
export const dynamic = 'force-dynamic';

const STATUSES = [
  { key: 'open', label: 'Open' },
  { key: 'actioned', label: 'Actioned' },
  { key: 'dismissed', label: 'Dismissed' },
] as const;

const KIND = { story: 'Story', comment: 'Comment', user: 'Account' } as const;

const stateTone = (s: string) =>
  s === 'hidden' || s === 'removed' || s === 'suspended' || s === 'deleted' ? 'bad' : s === 'published' || s === 'visible' || s === 'active' ? 'ok' : 'neutral';

function Actions({ g }: { g: AdminReportGroup }) {
  if (g.targetState === 'deleted') return <ModerateAction targetType={g.targetType} targetId={g.targetId} action="dismiss" />;
  return (
    <>
      {g.targetType === 'story' && g.targetState !== 'hidden' && <ModerateAction targetType="story" targetId={g.targetId} action="hide" />}
      {g.targetType === 'story' && g.targetState === 'hidden' && <ModerateAction targetType="story" targetId={g.targetId} action="restore" />}
      {g.targetType === 'comment' && g.targetState !== 'removed' && (
        <ModerateAction targetType="comment" targetId={g.targetId} action="remove_comment" />
      )}
      {g.targetType === 'user' && g.owner && (
        <Link
          href={`/admin/users?q=${encodeURIComponent(g.owner.username)}`}
          className="flex h-9 items-center rounded-full border border-line-strong bg-surface px-4 text-[13px] font-bold text-ink no-underline"
        >
          Open account
        </Link>
      )}
      <ModerateAction targetType={g.targetType} targetId={g.targetId} action="dismiss" />
    </>
  );
}

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ status?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const status = ReportStatus.catch('open').parse(sp.status);
  const page = await (await serverApi()).admin.reports({ status, cursor: sp.cursor, limit: 20 }, { cache: 'no-store' });

  return (
    <>
      <PageHeader title="Reports" sub="Reported stories, comments and accounts, most reported first. Every decision is in the audit log." />

      <nav aria-label="Report status" className="mb-4 flex gap-2">
        {STATUSES.map((s) => (
          <Link
            key={s.key}
            href={s.key === 'open' ? '/admin/reports' : `/admin/reports?status=${s.key}`}
            aria-current={s.key === status ? 'page' : undefined}
            className={`flex h-9 items-center rounded-full border px-4 text-sm font-semibold no-underline ${
              s.key === status ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
            }`}
          >
            {s.label}
          </Link>
        ))}
      </nav>

      {page.items.length === 0 ? (
        <Card>
          <p className="p-8 text-center text-sm text-muted">{status === 'open' ? 'Nothing to review. The queue is clear.' : 'No reports here yet.'}</p>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {page.items.map((g) => (
            <li key={`${g.targetType}:${g.targetId}`}>
              <Card className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em] text-muted">
                      {KIND[g.targetType]}
                      <Badge tone={stateTone(g.targetState)}>{g.targetState}</Badge>
                    </p>
                    <p className="mt-1 break-words text-[16px] font-bold">
                      {g.href ? (
                        <a href={g.href} target="_blank" rel="noopener">
                          {g.label}
                        </a>
                      ) : (
                        g.label
                      )}
                    </p>
                    {g.owner && g.targetType !== 'user' && (
                      <p className="text-[13px] text-muted">
                        by {g.owner.displayName} (@{g.owner.username})
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[22px] font-black tabular-nums leading-none">{g.reportCount}</p>
                    <p className="text-[12px] text-muted">{g.reportCount === 1 ? 'report' : 'reports'}</p>
                  </div>
                </div>

                <ul className="flex flex-wrap gap-1.5">
                  {g.reasons.map((r) => (
                    <li key={r.reason} className="rounded-full bg-chip px-2.5 py-1 text-[12px] font-semibold">
                      {REPORT_REASON_LABELS[r.reason]} · {r.count}
                    </li>
                  ))}
                </ul>
                {g.details.length > 0 && (
                  <ul className="flex flex-col gap-1 border-l-2 border-line pl-3 text-[13px] text-body">
                    {g.details.slice(0, 5).map((d, i) => (
                      <li key={i}>“{d}”</li>
                    ))}
                  </ul>
                )}
                <p className="text-[12px] text-muted">
                  First {formatDate(g.firstAt)} · latest {formatDate(g.lastAt)}
                </p>
                {status === 'open' && (
                  <div className="flex flex-wrap items-start gap-2">
                    <Actions g={g} />
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex gap-4">
        {sp.cursor && (
          <Link href={status === 'open' ? '/admin/reports' : `/admin/reports?status=${status}`} className="text-sm font-bold">
            First page
          </Link>
        )}
        {page.nextCursor && (
          <Link
            href={`/admin/reports?status=${status}&cursor=${encodeURIComponent(page.nextCursor)}`}
            className="text-sm font-bold text-ember-text"
          >
            Next page
          </Link>
        )}
      </div>
    </>
  );
}
