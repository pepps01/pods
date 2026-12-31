import { formatMoney, type EarningsTransaction, type Withdrawal } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { CreatorGate } from '../studio-ui';
import { PayoutAccountPanel } from './payout-account-panel';
import { WithdrawPanel } from './withdraw-panel';

export const metadata = { title: 'Earnings', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const TX_LABEL: Record<EarningsTransaction['type'], string> = {
  sale: 'Story unlock',
  tip: 'Tip',
  withdrawal: 'Withdrawal',
  withdrawal_returned: 'Withdrawal returned',
  refund: 'Refund',
};

const W_STATUS: Record<Withdrawal['status'], { label: string; tone: string }> = {
  requested: { label: 'Requested', tone: 'bg-chip text-body' },
  processing: { label: 'On its way', tone: 'bg-warning-soft text-warning' },
  paid: { label: 'Paid', tone: 'bg-success-soft text-success' },
  failed: { label: 'Failed', tone: 'bg-ember-soft text-ember-deep' },
};

const day = (iso: string) => new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(new Date(iso));

function Stat({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div className={`flex flex-col gap-1 rounded-card border p-4 ${strong ? 'border-ink bg-ink text-on-ink' : 'border-line bg-surface'}`}>
      <span className={`text-[12px] font-bold uppercase tracking-[0.06em] ${strong ? 'text-on-ink/70' : 'text-muted'}`}>{label}</span>
      <span className="text-[26px] font-black tabular-nums leading-tight">{value}</span>
      {note && <span className={`text-[12px] ${strong ? 'text-on-ink/70' : 'text-muted'}`}>{note}</span>}
    </div>
  );
}

export default async function EarningsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser('/studio/earnings');
  if (user.role === 'reader') return <CreatorGate />;

  const api = await serverApi();
  const init = { cache: 'no-store' as const };
  const [summary, stories, statement, withdrawals, account] = await Promise.all([
    api.earnings.summary(init),
    api.earnings.stories(init),
    api.earnings.transactions({ cursor: sp.cursor }, init),
    api.earnings.withdrawals({}, init),
    api.earnings.account(init),
  ]);
  const m = (v: string) => formatMoney(v, summary.currency);
  const fee = summary.platformFeeBps / 100;
  const inFlight = withdrawals.items.some((w) => w.status === 'requested' || w.status === 'processing');

  return (
    <main className="flex flex-col gap-6 px-4 py-6 lg:px-0">
      <div className="flex flex-col gap-1">
        <Link href="/studio" className="text-[13px] font-bold text-muted no-underline">
          ← Studio
        </Link>
        <h1 className="text-3xl font-black tracking-[-0.02em]">Earnings</h1>
        <p className="text-sm text-muted">
          You keep {100 - fee}% of each unlock and tip, after the payment provider&apos;s fee. New earnings are pending for {summary.pendingDays}{' '}
          days, then you can withdraw them.
        </p>
      </div>

      <section aria-label="Balances" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat strong label="Available" value={m(summary.availableMinor)} note="Ready to withdraw" />
        <Stat
          label="Pending"
          value={m(summary.pendingMinor)}
          note={summary.nextRelease ? `${m(summary.nextRelease.amountMinor)} clears ${formatDateTime(summary.nextRelease.at)}` : 'Nothing waiting'}
        />
        <Stat label="On its way" value={m(summary.inTransitMinor)} note="To your bank" />
        <Stat label="Earned so far" value={m(summary.lifetimeMinor)} note={`${m(summary.withdrawnMinor)} withdrawn`} />
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <WithdrawPanel
          availableMinor={summary.availableMinor}
          minMinor={summary.minWithdrawalMinor}
          currency={summary.currency}
          hasAccount={!!account.account}
          inFlight={inFlight}
        />
        <PayoutAccountPanel account={account.account} />
      </div>

      <section aria-labelledby="by-story" className="flex flex-col gap-3">
        <h2 id="by-story" className="text-[18px] font-black">
          By story
        </h2>
        {stories.items.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-5 text-sm text-muted">
            No earnings yet. Set a price on a story in its editor, or share your profile so readers can tip you.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-card border border-line bg-surface">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="border-b border-line text-[12px] uppercase tracking-[0.06em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-bold">Story</th>
                  <th className="px-4 py-3 text-right font-bold">Unlocks</th>
                  <th className="px-4 py-3 text-right font-bold">Tips</th>
                  <th className="px-4 py-3 text-right font-bold">You earned</th>
                </tr>
              </thead>
              <tbody>
                {stories.items.map((r) => (
                  <tr key={r.story.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/s/${r.story.slug ?? r.story.id}`} className="flex items-center gap-3 font-bold no-underline">
                        <span aria-hidden="true" className="h-8 w-6 shrink-0 rounded-md" style={{ background: r.story.coverColor }} />
                        <span className="truncate">{r.story.title || 'Untitled'}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.sales}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.tips}</td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums">{m(r.earnedMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="activity" className="flex flex-col gap-3">
        <h2 id="activity" className="text-[18px] font-black">
          Activity
        </h2>
        {statement.items.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-5 text-sm text-muted">Unlocks, tips and withdrawals will show here.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
            {statement.items.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold">
                    {TX_LABEL[t.type]}
                    {t.story && <span className="font-normal text-body"> · {t.story.title || 'Untitled'}</span>}
                  </p>
                  <p className="text-[12px] text-muted">
                    {formatDateTime(t.createdAt)}
                    {t.from && ` · from ${t.from}`}
                    {t.pendingUntil && ` · pending until ${day(t.pendingUntil)}`}
                    {t.withdrawalStatus && t.type === 'withdrawal' && ` · ${W_STATUS[t.withdrawalStatus].label}`}
                  </p>
                </div>
                <span className={`shrink-0 font-bold tabular-nums ${t.direction === 'in' ? 'text-success' : 'text-ink'}`}>
                  {t.direction === 'in' ? '+' : '−'}
                  {m(t.amountMinor)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-4">
          {sp.cursor && (
            <Link href="/studio/earnings" className="text-sm font-bold">
              Latest
            </Link>
          )}
          {statement.nextCursor && (
            <Link href={`/studio/earnings?cursor=${encodeURIComponent(statement.nextCursor)}`} className="text-sm font-bold text-ember-text">
              Older activity
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="withdrawals" className="flex flex-col gap-3">
        <h2 id="withdrawals" className="text-[18px] font-black">
          Withdrawals
        </h2>
        {withdrawals.items.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-5 text-sm text-muted">You have not withdrawn yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-surface">
            {withdrawals.items.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold tabular-nums">{m(w.amountMinor)}</p>
                  <p className="text-[12px] text-muted">
                    {w.account.bankName} ••{w.account.accountLast4} · {formatDateTime(w.createdAt)}
                    {w.paidAt && ` · paid ${formatDateTime(w.paidAt)}`}
                  </p>
                  {w.failureReason && <p className="text-[12px] text-ember-text">{w.failureReason}. The money is back in your balance.</p>}
                </div>
                <span className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${W_STATUS[w.status].tone}`}>{W_STATUS[w.status].label}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
