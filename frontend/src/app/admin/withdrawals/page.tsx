import { formatMoney, WithdrawalStatus } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { Badge, Card, formatDate, PageHeader } from '../ui';
import { RetryWithdrawal } from './retry-withdrawal';

export const metadata = { title: 'Withdrawals' };
export const dynamic = 'force-dynamic';

const TONE = { requested: 'neutral', processing: 'warn', paid: 'ok', failed: 'bad' } as const;
const LABEL = { requested: 'Requested', processing: 'Processing', paid: 'Paid', failed: 'Failed' } as const;

export default async function AdminWithdrawalsPage({ searchParams }: { searchParams: Promise<{ status?: string; cursor?: string }> }) {
  const sp = await searchParams;
  const status = WithdrawalStatus.safeParse(sp.status).success ? (sp.status as WithdrawalStatus) : undefined;
  const page = await (await serverApi()).admin.payments.withdrawals({ status, cursor: sp.cursor, limit: 25 }, { cache: 'no-store' });
  const href = (s?: string, cursor?: string) => {
    const u = new URLSearchParams();
    if (s) u.set('status', s);
    if (cursor) u.set('cursor', cursor);
    const q = u.toString();
    return q ? `/admin/withdrawals?${q}` : '/admin/withdrawals';
  };

  return (
    <>
      <PageHeader
        title="Withdrawals"
        sub="Creator payouts. The worker sends them and retries with backoff; after 5 failed sends, or 30 minutes with no answer, an admin can retry."
      />

      <nav aria-label="Withdrawal status" className="mb-4 flex flex-wrap gap-2">
        {[undefined, ...WithdrawalStatus.options].map((s) => (
          <Link
            key={s ?? 'all'}
            href={href(s)}
            aria-current={s === status ? 'page' : undefined}
            className={`flex h-9 items-center rounded-full border px-4 text-sm font-semibold no-underline ${
              s === status ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
            }`}
          >
            {s ? LABEL[s] : 'All'}
          </Link>
        ))}
      </nav>

      {page.items.length === 0 ? (
        <Card>
          <p className="p-8 text-center text-sm text-muted">No withdrawals here.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-[12px] uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="px-4 py-3 font-bold">Requested</th>
                <th className="px-4 py-3 font-bold">Creator</th>
                <th className="px-4 py-3 text-right font-bold">Amount</th>
                <th className="px-4 py-3 font-bold">To</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {page.items.map((w) => (
                <tr key={w.id} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(w.createdAt)}</td>
                  <td className="px-4 py-3">
                    <Link href={`/admin/users?q=${encodeURIComponent(w.creator.username)}`} className="font-bold">
                      {w.creator.displayName}
                    </Link>
                    <span className="block text-[12px] text-muted">@{w.creator.username}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{formatMoney(w.amountMinor, w.currency)}</td>
                  <td className="px-4 py-3 text-[13px]">
                    {w.account.accountName}
                    <span className="block text-muted">
                      {w.account.bankName} ••{w.account.accountLast4}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={TONE[w.status]}>{LABEL[w.status]}</Badge>
                    <span className="mt-1 block text-[12px] text-muted">
                      {w.attempts} {w.attempts === 1 ? 'send' : 'sends'}
                      {w.paidAt && ` · paid ${formatDate(w.paidAt)}`}
                    </span>
                    {w.failureReason && <span className="block max-w-[220px] text-[12px] text-ember-text">{w.failureReason}</span>}
                    {w.providerRef && <span className="block font-mono text-[11px] text-muted">{w.providerRef}</span>}
                  </td>
                  <td className="px-4 py-3 text-right">{w.canRetry && <RetryWithdrawal id={w.id} processing={w.status === 'processing'} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="mt-4 flex gap-4">
        {sp.cursor && (
          <Link href={href(status)} className="text-sm font-bold">
            First page
          </Link>
        )}
        {page.nextCursor && (
          <Link href={href(status, page.nextCursor)} className="text-sm font-bold text-ember-text">
            Older withdrawals
          </Link>
        )}
      </div>
    </>
  );
}
