import { formatMoney, type ReadingPosition, type StoryCard as Card } from '@pods/contracts';
import Link from 'next/link';
import { mediaSrc } from '@/lib/media';

export const storyHref = (s: Pick<Card, 'id' | 'slug'>) => `/s/${s.slug ?? s.id}`;

/** A story tile: cover photo (or colour), title, writer, length, and the reader's progress if any. */
export function StoryCard({ story, progress }: { story: Card; progress?: ReadingPosition | null }) {
  const done = progress ? Math.min(1, (progress.position + 1) / Math.max(1, story.segmentCount)) : 0;
  return (
    <Link href={storyHref(story)} className="group flex flex-col gap-2 no-underline">
      <div
        className="relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-tile p-3 text-white"
        style={{ background: `linear-gradient(180deg, ${story.coverColor} 0%, ${story.coverColor} 45%, #0E0D0C 130%)` }}
      >
        {story.coverMediaId && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaSrc(story.coverMediaId)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
            <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/80" />
          </>
        )}
        {story.access !== 'free' && story.priceMinor && (
          <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold">
            {story.access === 'preview' ? 'Preview · ' : ''}
            {formatMoney(story.priceMinor, story.currency)}
          </span>
        )}
        <p className="relative line-clamp-4 text-[17px] font-black leading-tight tracking-[-0.01em] group-hover:underline">
          {story.title || 'Untitled'}
        </p>
        {progress && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-white/25" aria-hidden="true">
            <span className="block h-full bg-ember" style={{ width: `${done * 100}%` }} />
          </span>
        )}
      </div>
      <div className="flex flex-col gap-0.5 text-ink">
        <span className="truncate text-[13px] font-bold">{story.creator.displayName}</span>
        <span className="text-[12px] text-muted">
          {progress
            ? progress.completed
              ? 'Finished'
              : `${progress.position + 1} of ${story.segmentCount}`
            : `${story.segmentCount} ${story.segmentCount === 1 ? 'screen' : 'screens'}`}
          {story.category ? ` · ${story.category.name}` : ''}
        </span>
      </div>
    </Link>
  );
}

export function StoryGrid({ children }: { children: React.ReactNode }) {
  return <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 xl:grid-cols-4">{children}</ul>;
}
