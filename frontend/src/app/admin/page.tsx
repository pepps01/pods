import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { AuditTable } from './audit-table';
import { Badge, Card, PageHeader } from './ui';

export const metadata = { title: 'Overview' };

export default async function AdminOverview() {
  const api = await serverApi();
  const [m, audit] = await Promise.all([api.admin.metrics({ cache: 'no-store' }), api.admin.auditLog({ limit: 8 })]);

  const tiles = [
    { label: 'Accounts', value: m.users.total, href: '/admin/users' },
    { label: 'New in 7 days', value: m.users.newLast7Days, href: '/admin/users' },
    { label: 'Creators', value: m.users.creators, href: '/admin/creators' },
    { label: 'Admins', value: m.users.admins, href: '/admin/users?role=admin' },
    { label: 'Suspended', value: m.users.suspended, href: '/admin/users?status=suspended' },
    { label: 'Categories', value: m.categories, href: '/admin/categories' },
  ];

  return (
    <>
      <PageHeader title="Overview" sub="Live numbers from the Pods database" />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="no-underline">
            <Card className="flex flex-col gap-1 p-4 hover:border-line-strong">
              <span className="text-[12px] font-semibold text-muted">{t.label}</span>
              <span className="text-[28px] font-black tabular-nums leading-none">{t.value.toLocaleString('en-NG')}</span>
            </Card>
          </Link>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_2fr]">
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">System health</h2>
            <Badge tone={m.health.status === 'ok' ? 'ok' : 'bad'}>
              {m.health.status === 'ok' ? 'All systems up' : 'Degraded'}
            </Badge>
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            {Object.entries(m.health.checks).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="capitalize text-body">{k}</dt>
                <dd>
                  <Badge tone={v === 'up' ? 'ok' : 'bad'}>{v}</Badge>
                </dd>
              </div>
            ))}
            <dt className="text-body">API version</dt>
            <dd className="text-right font-semibold">{m.health.version}</dd>
          </dl>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <h2 className="text-base font-bold">Recent admin activity</h2>
            <Link href="/admin/audit-log" className="text-sm font-bold text-ember-text">
              Full audit log
            </Link>
          </div>
          <AuditTable items={audit.items} compact />
        </Card>
      </div>
    </>
  );
}
