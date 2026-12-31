import Link from 'next/link';
import { LogoutButton } from '@/components/logout-button';
import { requireUser } from '@/lib/session';
import { AccountSettings } from './account-settings';

export const metadata = { title: 'Profile', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function ProfilePage() {
  const user = await requireUser('/profile');
  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <AccountSettings user={user} />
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
            className="flex h-11 items-center rounded-full bg-ink px-5 text-sm font-bold text-on-ink no-underline hover:text-on-ink"
          >
            Open admin
          </Link>
        )}
        <LogoutButton />
      </div>
    </main>
  );
}
