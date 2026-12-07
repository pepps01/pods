import { BottomNav, SideNav } from '@/components/app-nav';
import { hasSessionCookie } from '@/lib/session';

/** App chrome for every non-reader screen: sidebar on desktop, bottom nav on phones. */
export default async function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[1360px] gap-8 px-0 lg:px-6">
      <SideNav signedIn={await hasSessionCookie()} />
      <div className="min-w-0 flex-1 pb-[100px] lg:pb-16">{children}</div>
      <BottomNav />
    </div>
  );
}
