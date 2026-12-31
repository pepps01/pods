import type { Metadata, Viewport } from 'next';
import { Lato } from 'next/font/google';
import { Analytics } from '@/components/analytics';
import { JsonLd } from '@/components/json-ld';
import { ThemeWatcher } from '@/components/theme-watcher';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '@/lib/site';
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
  // Absolute URLs for share cards (Open Graph / X) and canonical links.
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: 'Pods · Read stories in segments', template: '%s · Pods' },
  description: SITE_DESCRIPTION,
  keywords: ['stories', 'serial fiction', 'short stories', 'writers', 'reading app', 'Nigeria', 'African stories', 'Pods'],
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  alternates: { canonical: '/' },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    locale: 'en_NG',
    url: '/',
    title: 'Pods · Read stories in segments',
    description: SITE_DESCRIPTION,
  },
  twitter: { card: 'summary_large_image', title: 'Pods · Read stories in segments', description: SITE_DESCRIPTION },
  formatDetection: { telephone: false, email: false, address: false },
};

const siteJsonLd = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/explore?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  },
  {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/icon.svg`,
  },
];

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
        <JsonLd data={siteJsonLd} />
        <ThemeWatcher />
        <Analytics />
      </body>
    </html>
  );
}
