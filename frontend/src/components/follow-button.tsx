'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { browserApi } from '@/lib/browser-api';

/**
 * Follow / Following toggle. Updates at once and rolls back if the request fails.
 * Visitors get a sign-in link that brings them back here.
 */
export function FollowButton({
  creatorId,
  initial,
  signedIn,
  tone = 'light',
  onChange,
}: {
  creatorId: string;
  initial: boolean;
  signedIn: boolean;
  tone?: 'light' | 'dark';
  onChange?: (following: boolean, followerCount: number) => void;
}) {
  const pathname = usePathname();
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const base = 'flex h-11 items-center rounded-full px-5 text-[14px] font-bold no-underline disabled:opacity-60';
  const on = tone === 'dark' ? 'border border-white/40 text-white hover:text-white' : 'border border-line-strong text-ink';
  const off = tone === 'dark' ? 'bg-white text-night hover:text-night' : 'bg-ink text-on-ink hover:text-on-ink';

  if (!signedIn) {
    return (
      <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={`${base} ${off}`}>
        Follow
      </Link>
    );
  }

  const toggle = async () => {
    const next = !following;
    setFollowing(next);
    setBusy(true);
    setFailed(false);
    try {
      const res = next ? await browserApi.users.follow(creatorId) : await browserApi.users.unfollow(creatorId);
      setFollowing(res.following);
      onChange?.(res.following, res.followerCount);
    } catch {
      setFollowing(!next);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={following}
      title={failed ? 'That did not work. Try again.' : undefined}
      className={`${base} ${following ? on : off}`}
    >
      {failed ? 'Try again' : following ? 'Following' : 'Follow'}
    </button>
  );
}
