'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BellIcon,
  ExploreIcon,
  HomeIcon,
  LibraryIcon,
  PlusIcon,
  ProfileIcon,
  StudioIcon,
} from './icons';
import { UnreadBadge } from './unread-badge';
import { Wordmark } from './wordmark';

const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname.startsWith(href);

const SIDE_ITEMS = [
  { href: '/', label: 'Home', Icon: HomeIcon },
  { href: '/explore', label: 'Explore', Icon: ExploreIcon },
  { href: '/library', label: 'Library', Icon: LibraryIcon },
  { href: '/notifications', label: 'Notifications', Icon: BellIcon },
  { href: '/studio', label: 'Studio', Icon: StudioIcon },
  { href: '/profile', label: 'Profile', Icon: ProfileIcon },
];

/** Desktop sidebar (Web · Home artboard). Hidden below the `lg` breakpoint. */
export function SideNav({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-6 py-6 lg:flex">
      <div className="px-3">
        <Wordmark size={32} />
      </div>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {SIDE_ITEMS.map(({ href, label, Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex h-12 items-center gap-3.5 rounded-xl px-3 text-[15px] no-underline ${
                active ? 'bg-surface font-bold text-ink' : 'font-medium text-body hover:bg-surface/60'
              }`}
            >
              <Icon size={22} filled={active && href === '/'} />
              {label}
              {href === '/notifications' && <UnreadBadge enabled={signedIn} className="ml-auto" />}
            </Link>
          );
        })}
      </nav>
      <Link
        href="/studio/new"
        className="flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-bold text-on-ink no-underline hover:text-on-ink"
      >
        <PlusIcon size={18} />
        Write a story
      </Link>
    </aside>
  );
}

const BOTTOM_ITEMS = [
  { href: '/', label: 'Home', Icon: HomeIcon },
  { href: '/explore', label: 'Explore', Icon: ExploreIcon },
  { href: '/studio/new', label: 'Create', Icon: PlusIcon, primary: true },
  { href: '/library', label: 'Library', Icon: LibraryIcon },
  { href: '/profile', label: 'Profile', Icon: ProfileIcon },
];

/** Phone bottom nav (Home artboard). Hidden from the `lg` breakpoint up. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-10 flex h-[84px] items-start justify-around border-t border-line bg-surface pt-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {BOTTOM_ITEMS.map(({ href, label, Icon, primary }) => {
        if (primary) {
          return (
            <Link
              key={href}
              href={href}
              aria-label={label}
              className="flex h-10 w-14 items-center justify-center rounded-tile bg-ink text-on-ink hover:text-on-ink"
            >
              <Icon />
            </Link>
          );
        }
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-11 w-16 flex-col items-center gap-[3px] text-[11px] no-underline ${
              active ? 'font-bold text-ink' : 'font-medium text-muted'
            }`}
          >
            <Icon filled={active && href === '/'} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
