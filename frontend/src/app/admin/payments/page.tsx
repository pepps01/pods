import { formatMoney, PaymentKind, PaymentStatus } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { Badge, Card, formatDate, PageHeader } from '../ui';
import { RefundPayment } from './refund-payment';
import { RunReconciliation } from './run-reconciliation';

export const metadata = { title: 'Payments' };
export const dynamic = 'force-dynamic';

const STATUS_TONE = { succeeded: 'ok', initiated: 'neutral', failed: 'bad', refunded: 'warn' } as const;
const FILTERS = [
  { label: 'All' },
  { label: 'Paid', status: 'succeeded' },
  { label: 'Started', status: 'initiated' },
  { label: 'Failed', status: 'failed' },
  { label: 'Refunded', status: 'refunded' },
] as const;

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-[12px] font-bold uppercase tracking-[0.06em] text-muted">{label}</span>
      <span className="text-[24px] font-black tabular-nums leading-tight">{value}</span>
      {note && <span className="text-[12px] text-muted">{note}</span>}
    </Card>
  );
}

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; kind?: string; q?: string; cursor?: string }>;
}) {
  const sp = await searchParams;
  const status = PaymentStatus.safeParse(sp.status).success ? (sp.status as PaymentStatus) : undefined;
  const kind = PaymentKind.safeParse(sp.kind).success ? (sp.kind as PaymentKind) : undefined;
  const q = sp.q?.trim() || undefined;
  const api = await serverApi();
  const init = { cache: 'no-store' as const };
  const [overview, recon, page] = await Promise.all([
    api.admin.payments.overview(init),
    api.admin.payments.reconciliation(init),
    api.admin.payments.list({ status, kind, q, cursor: sp.cursor, limit: 25 }, init),
  ]);
  const m = (v: string) => formatMoney(v, overview.currency);
  const href = (p: { status?: string; kind?: string; cursor?: string }) => {
    const u = new URLSearchParams();
    if (p.status) u.set('status', p.status);
    if (p.kind) u.set('kind', p.kind);
    if (q) u.set('q', q);
    if (p.cursor) u.set('cursor', p.cursor);
    const s = u.toString();
    return s ? `/admin/payments?${s}` : '/admin/payments';
  };
  const report = recon.report;

  return (
    <>
      <PageHeader title="Payments" sub="Story unlocks and tips. Amounts are what readers paid; earnings follow the ledger." />

      <section aria-label="Last 30 days" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Paid, 30 days" value={m(overview.grossMinor)} note={`${overview.paymentsCount} payments`} />
        <Tile label="Platform share, 30 days" value={m(overview.platformMinor)} />
        <Tile label="Owed to creators" value={m(overview.creatorLiabilityMinor)} note="Pending, available and on the way" />
        <Tile
          label="Withdrawals"
          value={String(overview.withdrawalsWaiting)}
          note={`waiting · ${overview.withdrawalsFailed} failed`}
        />
      </section>

      <Card className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="flex items-center gap-2 text-[15px] font-bold">
            Ledger reconciliation
            {report && <Badge tone={report.ok ? 'ok' : 'bad'}>{report.ok ? 'No drift' : 'Drift found'}</Badge>}
          </p>
          <p className="text-[13px] text-muted">
            {report
              ? `Last run ${formatDate(report.ranAt)}: ${report.walletsChecked} wallets, ${report.entriesChecked} entries, ${report.drifts.length} drifts, ${report.unbalancedTxns.length} unbalanced transactions.`
              : 'Not run yet. The worker runs it every night.'}
          </p>
          {report && !report.ok && (
            <ul className="mt-2 flex flex-col gap-0.5 text-[12px] text-ember-text">
              {report.drifts.slice(0, 5).map((d) => (
                <li key={`${d.walletId}:${d.bucket}`}>
                  {d.ownerType} wallet {d.walletId.slice(0, 8)} ({d.bucket}): cached {d.cachedMinor}, ledger {d.ledgerMinor}
                </li>
              ))}
              {report.unbalancedTxns.slice(0, 5).map((t) => (
                <li key={t}>Unbalanced transaction {t}</li>
              ))}
            </ul>
          )}
        </div>
        <RunReconciliation />
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Payment status" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => {
            const s = 'status' in f ? f.status : undefined;
            return (
              <Link
                key={f.label}
                href={href({ status: s, kind })}
                aria-current={s === status ? 'page' : undefined}
                className={`flex h-9 items-center rounded-full border px-4 text-sm font-semibold no-underline ${
                  s === status ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
                }`}
              >
                {f.label}
              </Link>
            );
          })}
        </nav>
        <nav aria-label="Payment kind" className="flex gap-2">
          {(['purchase', 'tip'] as const).map((k) => (
            <Link
              key={k}
              href={href({ status, kind: kind === k ? undefined : k })}
              aria-current={kind === k ? 'page' : undefined}
              className={`flex h-9 items-center rounded-full border px-4 text-sm font-semibold no-underline ${
                kind === k ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface text-ink'
              }`}
            >
              {k === 'purchase' ? 'Unlocks' : 'Tips'}
            </Link>
          ))}
        </nav>
        <form action="/admin/payments" className="ml-auto flex gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          {kind && <input type="hidden" name="kind" value={kind} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Reference, e.g. pods_…"
            aria-label="Find by payment reference"
            className="h-9 w-64 rounded-full border border-line bg-surface px-4 text-sm outline-none focus:border-ink"
          />
        </form>
      </div>

      {page.items.length === 0 ? (
        <Card>
          <p className="p-8 text-center text-sm text-muted">No payments match.</p>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-line text-[12px] uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="px-4 py-3 font-bold">When</th>
                <th className="px-4 py-3 font-bold">What</th>
                <th className="px-4 py-3 font-bold">Reader → writer</th>
                <th className="px-4 py-3 text-right font-bold">Amount</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Reference</th>
              </tr>
            </thead>
            <tbody>
              {page.items.map((p) => (
                <tr key={p.id} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDate(p.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className="font-bold">{p.kind === 'purchase' ? 'Unlock' : 'Tip'}</span>
                    {p.story && (
                      <a href={`/s/${p.story.slug ?? p.story.id}`} target="_blank" rel="noopener" className="block max-w-[220px] truncate text-[13px]">
                        {p.story.title || 'Untitled'}
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[13px]">
                    @{p.payer.username} → @{p.creator.username}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <span className="font-bold">{m(p.amountMinor)}</span>
                    {p.providerFeeMinor && <span className="block text-[12px] text-muted">fee {m(p.providerFeeMinor)}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge>
                    {p.status === 'succeeded' && (
                      <div className="pt-2">
                        <RefundPayment id={p.id} amountMinor={p.amountMinor} currency={p.currency} />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-muted">
                    {p.reference}
                    <span className="block">{p.provider}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="mt-4 flex gap-4">
        {sp.cursor && (
          <Link href={href({ status, kind })} className="text-sm font-bold">
            First page
          </Link>
        )}
        {page.nextCursor && (
          <Link href={href({ status, kind, cursor: page.nextCursor })} className="text-sm font-bold text-ember-text">
            Older payments
          </Link>
        )}
      </div>
    </>
  );
}
