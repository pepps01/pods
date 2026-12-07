'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export const ADMIN_NAV = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/creators', label: 'Creators' },
  { href: '/admin/stories', label: 'Stories' },
  { href: '/admin/reports', label: 'Reports' },
  { href: '/admin/payments', label: 'Payments' },
  { href: '/admin/withdrawals', label: 'Withdrawals' },
  { href: '/admin/featured', label: 'Featured' },
  { href: '/admin/collections', label: 'Collections' },
  { href: '/admin/categories', label: 'Categories' },
  { href: '/admin/audit-log', label: 'Audit log' },
] as const;

/** Dark sidebar from the "Web · Admin moderation" artboard. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-row flex-wrap gap-0.5 lg:flex-col">
      {ADMIN_NAV.map((item) => {
        const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`flex h-10 items-center gap-2 rounded-[10px] px-3 text-sm text-white no-underline hover:bg-white/10 hover:text-white ${
              active ? 'bg-white/12 font-bold' : 'font-medium'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
