import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { AuditTable } from '../audit-table';
import { Card, PageHeader } from '../ui';

export const metadata = { title: 'Audit log' };

const ENTITIES = [
  { value: '', label: 'Everything' },
  { value: 'user', label: 'Users' },
  { value: 'category', label: 'Categories' },
];

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; cursor?: string }>;
}) {
  const { entity, cursor } = await searchParams;
  const page = await (await serverApi()).admin.auditLog({ entity: entity || undefined, cursor, limit: 50 });

  return (
    <>
      <PageHeader title="Audit log" sub="Every admin action, newest first. Entries can't be edited or deleted.">
        <div className="flex flex-wrap gap-1.5">
          {ENTITIES.map((e) => {
            const on = (entity ?? '') === e.value;
            return (
              <Link
                key={e.value}
                href={e.value ? `/admin/audit-log?entity=${e.value}` : '/admin/audit-log'}
                className={`flex h-9 items-center rounded-full border px-3.5 text-[13px] font-semibold no-underline ${
                  on ? 'border-ink bg-ink text-on-ink hover:text-on-ink' : 'border-line bg-surface'
                }`}
              >
                {e.label}
              </Link>
            );
          })}
        </div>
      </PageHeader>
      <Card className="overflow-hidden pt-2">
        <AuditTable items={page.items} />
      </Card>
      <div className="mt-4 flex gap-3">
        {cursor && (
          <Link href={entity ? `/admin/audit-log?entity=${entity}` : '/admin/audit-log'} className="text-sm font-bold">
            Newest
          </Link>
        )}
        {page.nextCursor && (
          <Link
            href={`/admin/audit-log?${new URLSearchParams({ ...(entity ? { entity } : {}), cursor: page.nextCursor })}`}
            className="text-sm font-bold text-ember-text"
          >
            Older entries
          </Link>
        )}
      </div>
    </>
  );
}
