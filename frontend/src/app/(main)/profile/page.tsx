import Link from 'next/link';
import { LogoutButton } from '@/components/logout-button';
import { requireUser } from '@/lib/session';

export const metadata = { title: 'Profile' };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await requireUser('/profile');
  const initials = user.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <section className="flex items-center gap-4 rounded-card border border-line bg-surface p-5">
        <span
          aria-hidden="true"
          className="flex size-16 shrink-0 items-center justify-center rounded-full bg-[#2F5D50] text-xl font-bold text-white"
        >
          {initials}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="text-2xl font-black tracking-[-0.02em]">{user.displayName}</h1>
          <p className="text-sm text-muted">
            @{user.username} · {user.role === 'reader' ? 'Reader' : user.role === 'creator' ? 'Creator' : 'Admin'}
          </p>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-card border border-line bg-surface p-5 text-[15px] leading-relaxed text-body">
        <p>
          Editing your bio and avatar, and switching on creator mode, arrive with the rest of M1 (accounts &amp;
          profiles).
        </p>
        {!user.emailVerified && <p className="text-sm text-muted">Email verification is coming soon too.</p>}
      </section>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/u/${user.username}`}
          className="flex h-11 items-center rounded-full border border-line-strong px-5 text-sm font-bold no-underline"
        >
          View public profile
        </Link>
        {user.role === 'admin' && (
          <Link
            href="/admin"
            className="flex h-11 items-center rounded-full bg-ink px-5 text-sm font-bold text-white no-underline hover:text-white"
          >
            Open admin
          </Link>
        )}
        <LogoutButton />
      </div>
    </main>
  );
}
