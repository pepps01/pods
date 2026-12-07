'use client';

import type { PublicProfile } from '@pods/contracts';
import { useState } from 'react';
import { FollowButton } from '@/components/follow-button';
import { TipSheet } from '@/components/story-social';

const n = (v: number) => new Intl.NumberFormat('en-NG', { notation: 'compact' }).format(v);

/** Counts plus the Follow button, so the follower count moves with it. */
export function ProfileCounts({ profile, signedIn }: { profile: PublicProfile; signedIn: boolean }) {
  const [followers, setFollowers] = useState(profile.followerCount);
  const [tipping, setTipping] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
      <p className="text-sm text-body">
        <strong className="font-bold text-ink">{n(profile.storyCount)}</strong> stories ·{' '}
        <strong className="font-bold text-ink">{n(followers)}</strong> {followers === 1 ? 'follower' : 'followers'} ·{' '}
        <strong className="font-bold text-ink">{n(profile.followingCount)}</strong> following
      </p>
      {profile.isCreator && !profile.isSelf && (
        <FollowButton
          creatorId={profile.id}
          initial={!!profile.isFollowing}
          signedIn={signedIn}
          onChange={(_, count) => setFollowers(count)}
        />
      )}
      {profile.isCreator && !profile.isSelf && signedIn && (
        <button
          type="button"
          onClick={() => setTipping(true)}
          className="flex h-11 items-center rounded-full border border-line-strong px-5 text-[14px] font-bold text-ink"
        >
          Send a tip
        </button>
      )}
      {tipping && (
        <div className="fixed inset-0 z-50 flex justify-center">
          <div className="relative h-full w-full max-w-[480px]">
            <TipSheet creatorId={profile.id} creatorName={profile.displayName} onClose={() => setTipping(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
