import { ApiError } from '@pods/api-client';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { StoryCard, StoryGrid } from '@/components/story-card';
import { publicApi, serverApi } from '@/lib/api';
import { getSessionUser } from '@/lib/session';
import { ProfileCounts } from './profile-counts';
import { mediaSrc } from '@/lib/media';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ username: string }>; searchParams: Promise<{ cursor?: string }> };

const loadPublic = cache((username: string) => publicApi.users.profile(username, { cache: 'no-store' }).catch(() => null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const p = await loadPublic(username);
  if (!p) return { title: 'Profile', robots: { index: false } };
  const url = `/u/${p.username}`;
  return {
    title: `${p.displayName} (@${p.username})`,
    description: p.bio ?? `Stories by ${p.displayName} on Pods`,
    alternates: { canonical: url },
    openGraph: { url, title: p.displayName, description: p.bio ?? `Stories by ${p.displayName} on Pods`, type: 'profile' },
  };
}

export default async function ProfilePage({ params, searchParams }: Props) {
  const { username } = await params;
  const { cursor } = await searchParams;
  const user = await getSessionUser(`/u/${username}`);
  const api = user ? await serverApi() : publicApi;
  const [profile, stories] = await Promise.all([
    api.users.profile(username, { cache: 'no-store' }).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404) notFound();
      throw e;
    }),
    api.users.stories(username, { cursor, limit: 24 }, { cache: 'no-store' }).catch(() => null),
  ]);
  const initials = profile.displayName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <main className="flex flex-col gap-6 px-4 py-6 lg:px-0">
      <section className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:flex-row sm:items-center">
        {profile.avatarMediaId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaSrc(profile.avatarMediaId)}
            alt=""
            className="size-20 shrink-0 rounded-full object-cover ring-[3px] ring-ember ring-offset-2"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex size-20 shrink-0 items-center justify-center rounded-full bg-[#2F5D50] text-2xl font-bold text-white ring-[3px] ring-ember ring-offset-2"
          >
            {initials}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-[28px] font-black leading-tight tracking-[-0.02em]">{profile.displayName}</h1>
          <p className="text-sm text-muted">@{profile.username}</p>
          {profile.bio && <p className="mt-1 max-w-xl text-[15px] leading-relaxed text-body">{profile.bio}</p>}
          <ProfileCounts profile={profile} signedIn={!!user} />
        </div>
        {profile.isSelf && (
          <Link
            href="/profile"
            className="flex h-11 items-center self-start rounded-full border border-line-strong px-5 text-sm font-bold no-underline sm:self-center"
          >
            Your account
          </Link>
        )}
      </section>

      <section aria-labelledby="stories-h" className="flex flex-col gap-3">
        <h2 id="stories-h" className="text-base font-bold">
          Stories
        </h2>
        {stories?.items.length ? (
          <StoryGrid>
            {stories.items.map((s) => (
              <li key={s.id}>
                <StoryCard story={s} />
              </li>
            ))}
          </StoryGrid>
        ) : (
          <p className="rounded-card border border-line bg-surface px-5 py-8 text-center text-sm text-muted">
            {profile.isCreator ? 'No published stories right now.' : `${profile.displayName} reads on Pods but has not published yet.`}
          </p>
        )}
        {stories?.nextCursor && (
          <Link
            href={`/u/${profile.username}?cursor=${encodeURIComponent(stories.nextCursor)}`}
            className="self-center rounded-full border border-line bg-surface px-5 py-2.5 text-sm font-bold no-underline"
          >
            Older stories
          </Link>
        )}
      </section>
    </main>
  );
}
