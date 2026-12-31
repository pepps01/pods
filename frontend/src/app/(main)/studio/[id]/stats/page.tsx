import { ApiError } from '@pods/api-client';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { CreatorGate } from '../../studio-ui';

export const metadata = { title: 'Story stats', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');

export default async function StoryStatsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/studio/${id}/stats`);
  if (user.role === 'reader') return <CreatorGate />;
  const api = await serverApi();
  const notFoundOn404 = (e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) notFound();
    throw e;
  };
  const [story, stats] = await Promise.all([
    api.studio.story(id, { cache: 'no-store' }).catch(notFoundOn404),
    api.studio.stats(id, { cache: 'no-store' }).catch(notFoundOn404),
  ]);
  const top = Math.max(1, ...stats.reached);
  const peakDay = Math.max(1, ...stats.daily.map((d) => d.readers));

  const tiles = [
    { label: 'Readers', value: stats.readers.toLocaleString(), note: `${stats.opens.toLocaleString()} opens` },
    { label: 'Finished', value: stats.completions.toLocaleString(), note: `${pct(stats.completions, stats.readers)} of readers` },
    ...(story.pricing.access !== 'free'
      ? [{ label: 'Unlocks', value: stats.unlocks.toLocaleString(), note: `${pct(stats.unlocks, stats.paywallViews)} of ${stats.paywallViews.toLocaleString()} who saw the paywall` }]
      : []),
    { label: 'Likes', value: stats.likes.toLocaleString(), note: `${stats.comments.toLocaleString()} comments` },
  ];

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <header className="flex flex-col gap-1">
        <Link href={`/studio/${id}`} className="text-sm font-bold text-ember-text">
          ← Back to the story
        </Link>
        <h1 className="text-3xl font-black tracking-[-0.02em]">{story.title || 'Untitled'}</h1>
        <p className="text-sm text-muted">Last 30 days · {stats.readsCount.toLocaleString()} readers all time</p>
      </header>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <li key={t.label} className="flex flex-col gap-1 rounded-card border border-line bg-surface p-4">
            <span className="text-[13px] font-semibold text-muted">{t.label}</span>
            <span className="text-2xl font-black tabular-nums">{t.value}</span>
            <span className="text-[12px] text-muted">{t.note}</span>
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5" aria-labelledby="dropoff-h">
        <h2 id="dropoff-h" className="text-lg font-black">
          Where readers stop
        </h2>
        <p className="text-sm text-muted">How many readers reached each screen. A sharp drop shows where people lose interest.</p>
        {stats.readers === 0 ? (
          <p className="text-[15px] text-body">No readers in the last 30 days yet.</p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {stats.reached.map((n, i) => (
              <li key={i} className="grid grid-cols-[4rem_1fr_4rem] items-center gap-3 text-[13px]">
                <span className="text-muted">Screen {i + 1}</span>
                <span className="h-3 overflow-hidden rounded-full bg-chip" aria-hidden="true">
                  <span className="block h-full rounded-full bg-ink" style={{ width: `${(n / top) * 100}%` }} />
                </span>
                <span className="text-right font-bold tabular-nums">{n.toLocaleString()}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5" aria-labelledby="daily-h">
        <h2 id="daily-h" className="text-lg font-black">
          Readers per day
        </h2>
        <div className="flex h-32 items-end gap-[3px]" role="img" aria-label={`Readers per day for the last 30 days, at most ${peakDay}`}>
          {stats.daily.map((d) => (
            <span
              key={d.day}
              title={`${d.day}: ${d.readers}`}
              className="flex-1 rounded-t bg-ink"
              style={{ height: `${Math.max(2, (d.readers / peakDay) * 100)}%`, opacity: d.readers ? 1 : 0.15 }}
            />
          ))}
        </div>
        <div className="flex justify-between text-[12px] text-muted">
          <span>{stats.daily[0]?.day}</span>
          <span>{stats.daily.at(-1)?.day}</span>
        </div>
      </section>
    </main>
  );
}
