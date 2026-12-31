import { formatMoney, type NotificationItem } from '@pods/contracts';
import Link from 'next/link';
import { serverApi } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { requireUser } from '@/lib/session';
import { MarkAllRead } from './mark-all-read';

export const metadata = { title: 'Notifications', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const storyPath = (s: NonNullable<NotificationItem['story']>) => `/s/${s.slug ?? s.id}`;

/** One line per notification type, plus where tapping it goes. */
function describe(n: NotificationItem): { text: React.ReactNode; href: string | null } {
  const who = <b>{n.actor?.displayName ?? 'Someone'}</b>;
  const title = <b>{n.story?.title || 'your story'}</b>;
  const quote = n.comment ? <span className="text-muted"> “{n.comment.excerpt}”</span> : null;
  const reason = n.reason ? <span className="block text-muted">Reason: {n.reason}</span> : null;
  const story = n.story ? storyPath(n.story) : null;
  switch (n.type) {
    case 'story.published':
      return { text: <>{who} published {title}</>, href: story };
    case 'story.liked':
      return { text: <>{who} liked {title}</>, href: story };
    case 'story.commented':
      return { text: <>{who} commented on {title}:{quote}</>, href: story };
    case 'comment.replied':
      return { text: <>{who} replied to your comment on {title}:{quote}</>, href: story };
    case 'user.followed':
      return { text: <>{who} started following you</>, href: n.actor ? `/u/${n.actor.username}` : null };
    case 'story.hidden':
      return { text: <>Moderators hid {title}. Readers cannot open it for now.{reason}</>, href: n.story ? `/studio/${n.story.id}` : null };
    case 'story.restored':
      return { text: <>{title} is visible to readers again.{reason}</>, href: story };
    case 'comment.removed':
      return { text: <>Moderators removed your comment on {title}.{reason}</>, href: story };
    case 'story.unlocked':
      return { text: <>{who} unlocked {title}{n.amountMinor ? <> for <b>{formatMoney(n.amountMinor)}</b></> : null}</>, href: story };
    case 'tip.received':
      return {
        text: (
          <>
            {who} sent you a <b>{n.amountMinor ? formatMoney(n.amountMinor) : ''}</b> tip{n.story ? <> for {title}</> : null}
            {n.message ? <span className="block text-muted">“{n.message}”</span> : null}
          </>
        ),
        href: n.actor ? `/u/${n.actor.username}` : null,
      };
    case 'withdrawal.paid':
      return { text: <>Your withdrawal of <b>{n.amountMinor ? formatMoney(n.amountMinor) : ''}</b> has been paid to your bank.</>, href: '/studio/earnings' };
    case 'withdrawal.failed':
      return {
        text: <>Your withdrawal of <b>{n.amountMinor ? formatMoney(n.amountMinor) : ''}</b> failed. The money is back in your balance.{reason}</>,
        href: '/studio/earnings',
      };
  }
}

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ cursor?: string }> }) {
  const { cursor } = await searchParams;
  await requireUser('/notifications');
  const page = await (await serverApi()).notifications.list(cursor, { cache: 'no-store' });

  return (
    <main className="flex flex-col gap-5 px-4 py-6 lg:px-0">
      <div className="flex items-baseline justify-between">
        <h1 className="text-3xl font-black tracking-[-0.02em]">Notifications</h1>
        {page.unreadCount > 0 && <p className="text-[13px] font-bold text-ember-text">{page.unreadCount} new</p>}
      </div>
      <MarkAllRead hasUnread={page.unreadCount > 0} />
      {page.items.length ? (
        <ul className="flex flex-col overflow-hidden rounded-card border border-line bg-surface">
          {page.items.map((n) => {
            const { text, href } = describe(n);
            const body = (
              <>
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-full text-[15px] font-black text-white"
                  style={{ background: n.story?.coverColor ?? '#2F5D50' }}
                >
                  {(n.actor?.displayName ?? 'P').slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 text-[14px] leading-snug text-ink">{text}</span>
                <span className="shrink-0 text-[12px] text-muted">{timeAgo(n.createdAt)}</span>
                {!n.read && <span className="size-2 shrink-0 rounded-full bg-ember" aria-label="New" />}
              </>
            );
            const cls = `flex items-start gap-3 px-4 py-3.5 no-underline ${n.read ? '' : 'bg-ember-soft/40'}`;
            return (
              <li key={n.id} className="border-b border-line last:border-b-0">
                {href ? (
                  <Link href={href} className={`${cls} hover:bg-ground`}>
                    {body}
                  </Link>
                ) : (
                  <div className={cls}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-card border border-line bg-surface px-5 py-8 text-center">
          <p className="text-lg font-bold">Nothing yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
            New stories from writers you follow, likes, comments, replies and new followers show up here.
          </p>
        </div>
      )}
      {page.nextCursor && (
        <Link
          href={`/notifications?cursor=${encodeURIComponent(page.nextCursor)}`}
          className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
        >
          Older
        </Link>
      )}
    </main>
  );
}
