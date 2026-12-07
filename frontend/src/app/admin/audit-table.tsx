import type { AuditEntry } from '@pods/contracts';
import { formatDate } from './ui';

const ACTION_LABELS: Record<string, string> = {
  'user.suspend': 'Suspended user',
  'user.reactivate': 'Reactivated user',
  'user.role_change': 'Changed role',
  'user.create_admin': 'Created admin',
  'category.create': 'Created category',
  'category.update': 'Updated category',
  'category.delete': 'Deleted category',
};

/** Shows only the fields that changed between before and after. */
function diff(before: unknown, after: unknown): string {
  const b = (before ?? {}) as Record<string, unknown>;
  const a = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter(
    (k) => k !== 'id' && JSON.stringify(b[k]) !== JSON.stringify(a[k]),
  );
  return keys
    .map((k) => {
      const from = b[k] === undefined ? '' : `${String(b[k])} → `;
      return `${k}: ${from}${a[k] === undefined ? '(removed)' : String(a[k])}`;
    })
    .join(' · ');
}

export function AuditTable({ items, compact = false }: { items: AuditEntry[]; compact?: boolean }) {
  if (!items.length) return <p className="px-5 pb-6 text-sm text-muted">No admin actions yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-y border-line bg-ground/60 text-[12px] font-semibold text-muted">
          <tr>
            <th className="px-5 py-2 font-semibold">When</th>
            <th className="px-3 py-2 font-semibold">Admin</th>
            <th className="px-3 py-2 font-semibold">Action</th>
            <th className="px-3 py-2 font-semibold">Change</th>
            {!compact && <th className="px-3 py-2 font-semibold">Reason</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id} className="border-b border-[#EFEDE9] align-top last:border-0">
              <td className="whitespace-nowrap px-5 py-3 text-muted">{formatDate(e.createdAt)}</td>
              <td className="px-3 py-3 font-semibold">@{e.admin.username}</td>
              <td className="px-3 py-3">
                <span className="font-semibold">{ACTION_LABELS[e.action] ?? e.action}</span>
                <span className="block font-mono text-[11px] text-muted">
                  {e.entity}:{e.entityId.slice(0, 8)}
                </span>
              </td>
              <td className="px-3 py-3 text-body">{diff(e.before, e.after) || '—'}</td>
              {!compact && <td className="px-3 py-3 text-body">{e.reason ?? '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
