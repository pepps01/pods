import { ImageResponse } from 'next/og';
import { SITE_DESCRIPTION, SITE_NAME } from '@/lib/site';

export const alt = 'Pods · Read stories in segments';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Default preview card for the home page and any page without its own image (WhatsApp, X, Slack). */
export default function OgImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 80,
          background: '#121212',
          color: '#F5F4F1',
        }}
      >
        <div style={{ display: 'flex', fontSize: 96, fontWeight: 900, letterSpacing: -3 }}>
          {SITE_NAME.toLowerCase()}
          <span style={{ color: '#FF5A36' }}>.</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div style={{ display: 'flex', fontSize: 64, fontWeight: 900, lineHeight: 1.1, maxWidth: 1000 }}>
            Read stories in segments. Follow the writers you love.
          </div>
          <div style={{ display: 'flex', fontSize: 30, color: '#B8B5AE', maxWidth: 1000 }}>
            {SITE_DESCRIPTION.length > 140 ? `${SITE_DESCRIPTION.slice(0, 137)}…` : SITE_DESCRIPTION}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
