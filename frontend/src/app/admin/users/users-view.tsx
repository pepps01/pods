import { Role, UserStatus } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { requireUser } from '@/lib/session';
import { Badge, Card, formatDate, PageHeader } from '../ui';
import { UserActions } from './user-actions';

export type Search = { q?: string; role?: string; status?: string; cursor?: string };

export async function UsersView({ sp, title, fixedRole }: { sp: Search; title: string; fixedRole?: 'creator' }) {
  const role = fixedRole ?? (Role.safeParse(sp.role).success ? (sp.role as Role) : undefined);
  const status = UserStatus.safeParse(sp.status).success ? (sp.status as UserStatus) : undefined;
  const [me, page] = await Promise.all([
    requireUser('/admin/users'),
    (await serverApi()).admin.users.list({ q: sp.q, role, status, cursor: sp.cursor, limit: 25 }),
  ]);

  const base = fixedRole ? '/admin/creators' : '/admin/users';
  const link = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    const merged = { q: sp.q, role: fixedRole ? undefined : sp.role, status: sp.status, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <>
      <PageHeader
        title={title}
        sub={fixedRole ? 'Accounts with creator mode on' : 'Search accounts, change roles, suspend or reactivate'}
      />

      <form action={base} className="mb-4 flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-[240px] flex-1 items-center rounded-full border border-line bg-surface px-4">
          <span className="sr-only">Search by name, @username or email</span>
          <input
            name="q"
            type="search"
            defaultValue={sp.q}
            placeholder="Search by name, @username or email"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
          />
        </label>
        {!fixedRole && (
          <label className="flex h-10 items-center rounded-full border border-line bg-surface px-3 text-sm">
            <span className="sr-only">Role</span>
            <select name="role" defaultValue={sp.role ?? ''} className="bg-transparent outline-none">
              <option value="">All roles</option>
              <option value="reader">Readers</option>
              <option value="creator">Creators</option>
              <option value="admin">Admins</option>
            </select>
          </label>
        )}
        <label className="flex h-10 items-center rounded-full border border-line bg-surface px-3 text-sm">
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={sp.status ?? ''} className="bg-transparent outline-none">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <button type="submit" className="h-10 rounded-full bg-ink px-5 text-sm font-bold text-white">
          Search
        </button>
      </form>

      <Card className="overflow-hidden">
        {page.items.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">No accounts match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line bg-ground/60 text-[12px] text-muted">
                <tr>
                  <th className="px-5 py-2.5 font-semibold">Account</th>
                  <th className="px-3 py-2.5 font-semibold">Role</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Joined</th>
                  <th className="px-5 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((u) => (
                  <tr key={u.id} className="border-b border-[#EFEDE9] last:border-0">
                    <td className="px-5 py-3">
                      <span className="block font-semibold">{u.displayName}</span>
                      <span className="block text-[12px] text-muted">
                        @{u.username} · {u.email}
                        {!u.emailVerified && ' · unverified'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={u.role === 'admin' ? 'ink' : u.role === 'creator' ? 'warn' : 'neutral'}>{u.role}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={u.status === 'active' ? 'ok' : 'bad'}>{u.status}</Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted">{formatDate(u.createdAt)}</td>
                    <td className="px-5 py-3 text-right">
                      {u.id === me.id ? (
                        <span className="text-[12px] text-muted">That&apos;s you</span>
                      ) : (
                        <UserActions user={u} />
                      )}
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
