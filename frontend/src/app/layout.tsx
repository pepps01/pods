import type { Metadata, Viewport } from 'next';
import { Lato } from 'next/font/google';
import { Analytics } from '@/components/analytics';
import { ThemeWatcher } from '@/components/theme-watcher';
import { themeBootScript } from '@/lib/theme';
import './globals.css';

const lato = Lato({
  weight: ['400', '700', '900'],
  style: ['normal', 'italic'],
  subsets: ['latin'],
  variable: '--font-lato',
  display: 'swap',
});

export const metadata: Metadata = {
  // Absolute URLs for share cards (Open Graph / X).
  metadataBase: new URL(process.env.SITE_URL ?? 'http://localhost:3000'),
  title: { default: 'Pods', template: '%s · Pods' },
  description: 'Stories you read like a status. Follow writers, tap through, pay for the ones you love.',
};

export const viewport: Viewport = {
  // Browser chrome follows the system setting (it cannot see an in-app override).
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F4F1' },
    { media: '(prefers-color-scheme: dark)', color: '#121110' },
  ],
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme is set by the boot script before React loads, so the server cannot match it.
    <html lang="en" className={lato.variable} suppressHydrationWarning>
      <head>
        {/* Fixed string from lib/theme.ts; no user input. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>
        {children}
        <ThemeWatcher />
        <Analytics />
      </body>
    </html>
  );
}
