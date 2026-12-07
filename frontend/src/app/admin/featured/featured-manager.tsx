'use client';

import type { AdminFeaturedItem, FeaturedKind } from '@pods/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';
import { adminErrorText } from '../admin-errors';
import { Badge, Card, formatDate } from '../ui';

const inputCls = 'h-10 rounded-xl border border-line bg-surface px-3 text-sm outline-none focus:border-ink';

export function FeaturedManager({ items }: { items: AdminFeaturedItem[] }) {
  const router = useRouter();
  const [kind, setKind] = useState<FeaturedKind>('story');
  const [ref, setRef] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
      return true;
    } catch (e) {
      setError(adminErrorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() =>
            browserApi.admin.featured.create({
              kind,
              ref,
              sortOrder,
              endsAt: endsAt ? new Date(endsAt).toISOString() : null,
            }),
          );
          if (ok) {
            setRef('');
            setEndsAt('');
          }
        }}
        className="flex flex-wrap items-end gap-2 rounded-[18px] border border-line bg-surface p-4"
      >
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as FeaturedKind)} className={inputCls}>
            <option value="story">Story</option>
            <option value="creator">Writer</option>
          </select>
        </label>
        <label className="flex min-w-[240px] flex-1 flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">{kind === 'story' ? 'Story link or slug' : 'Writer @username'}</span>
          <input
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            placeholder={kind === 'story' ? 'https://…/s/the-last-danfo-home-3df67959' : '@username'}
            required
            className={inputCls}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Ends (optional)</span>
          <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputCls} />
        </label>
        <label className="flex w-20 flex-col gap-1">
          <span className="text-[12px] font-semibold text-muted">Order</span>
          <input type="number" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value) || 0)} className={inputCls} />
        </label>
        <button type="submit" disabled={busy} className="h-10 rounded-full bg-ink px-5 text-sm font-bold text-on-ink disabled:opacity-60">
          Feature
        </button>
        {error && (
          <p role="alert" className="w-full text-[13px] font-semibold text-ember-text">
            {error}
          </p>
        )}
      </form>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-line text-[12px] text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">Item</th>
              <th className="px-3 py-3 font-semibold">Type</th>
              <th className="px-3 py-3 font-semibold">Window</th>
              <th className="px-3 py-3 font-semibold">Order</th>
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-muted">
                  Nothing featured. Explore shows trending stories and collections until you add something.
                </td>
              </tr>
            )}
            {items.map((f) => (
              <tr key={f.id} className="border-b border-line last:border-0">
                <td className="px-5 py-3">
                  <a
                    href={f.handle ? (f.kind === 'story' ? `/s/${f.handle}` : `/u/${f.handle}`) : undefined}
                    target="_blank"
                    rel="noopener"
                    className="font-semibold"
                  >
                    {f.label}
                  </a>{' '}
                  {f.active ? <Badge tone="ok">Live</Badge> : <Badge>Not showing</Badge>}
                </td>
                <td className="px-3 py-3">{f.kind === 'story' ? 'Story' : 'Writer'}</td>
                <td className="whitespace-nowrap px-3 py-3 text-muted">
                  {formatDate(f.startsAt)} → {f.endsAt ? formatDate(f.endsAt) : 'no end'}
                </td>
                <td className="px-3 py-3 tabular-nums">{f.sortOrder}</td>
                <td className="px-5 py-3 text-right">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(() => browserApi.admin.featured.remove(f.id))}
                    className="text-[13px] font-bold text-ember-text disabled:opacity-60"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
