import { ImageResponse } from 'next/og';
import { publicApi } from '@/lib/api';

export const alt = 'A story on Pods';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Preview card for WhatsApp, X and others: cover colour, title, writer. */
export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const story = await publicApi.reader.story(slug, { next: { revalidate: 300 } } as RequestInit).catch(() => null);
  const title = story?.title || 'A story on Pods';
  const cover = story?.coverColor ?? '#1F3A5F';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 72,
          color: 'white',
          background: `linear-gradient(160deg, ${cover} 0%, ${cover} 40%, #0E0D0C 100%)`,
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 36, fontWeight: 900 }}>
          <div style={{ width: 28, height: 28, borderRadius: 14, background: '#FF5A36' }} />
          pods
        </div>
        <div style={{ display: 'flex', fontSize: title.length > 60 ? 64 : 84, fontWeight: 900, lineHeight: 1.05, letterSpacing: -2 }}>
          {title.length > 110 ? `${title.slice(0, 109)}…` : title}
        </div>
        <div style={{ display: 'flex', fontSize: 34, opacity: 0.85 }}>
          {story ? `by ${story.creator.displayName} · ${story.segmentCount} screens` : 'Stories you read like a status'}
        </div>
      </div>
    ),
    size,
  );
}
