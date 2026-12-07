import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LogoutButton } from '@/components/logout-button';
import { requireUser } from '@/lib/session';
import { AdminNav } from './admin-nav';

export const metadata: Metadata = { title: { default: 'Admin', template: '%s · Pods admin' }, robots: 'noindex' };
export const dynamic = 'force-dynamic';

/**
 * Every admin page is gated here (and again by the API on every call).
 * Non-admins get a 404, so the admin area isn't advertised.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser('/admin');
  if (user.role !== 'admin') notFound();

  return (
    <div className="flex min-h-dvh flex-col bg-ground lg:flex-row">
      <aside className="flex shrink-0 flex-col gap-5 bg-night px-3.5 py-5 text-white lg:sticky lg:top-0 lg:h-dvh lg:w-[232px]">
        <Link href="/admin" className="flex items-baseline gap-2 px-2.5 text-white no-underline hover:text-white">
          <span className="text-[26px] font-black tracking-[-0.03em]">
            pods<span className="text-ember">.</span>
          </span>
          <span className="text-xs font-semibold text-white/65">Admin</span>
        </Link>
        <AdminNav />
        <div className="mt-auto hidden flex-col gap-3 px-2.5 lg:flex">
          <p className="text-xs text-white/65">
            Signed in as <span className="font-bold text-white">@{user.username}</span>
          </p>
          <div className="flex gap-2">
            <Link href="/" className="text-xs font-semibold text-white/80 underline hover:text-white">
              Back to Pods
            </Link>
          </div>
          <LogoutButton className="h-9 rounded-full border border-white/25 px-4 text-xs font-semibold text-white disabled:opacity-60" />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-7">{children}</main>
    </div>
  );
}
