import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

/** Home-screen icon for iOS: the "p" and ember dot from the pods. wordmark, full bleed. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#121212' }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <rect x="15" y="19" width="8" height="34" rx="4" fill="#FFFFFF" />
          <circle cx="30" cy="30" r="11" fill="none" stroke="#FFFFFF" strokeWidth="8" />
          <circle cx="49" cy="47" r="6" fill="#FF5A36" />
        </svg>
      </div>
    ),
    size,
  );
}
