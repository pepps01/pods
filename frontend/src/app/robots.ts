import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/s/', '/u/', '/explore'],
        disallow: ['/admin', '/studio', '/library', '/notifications', '/profile', '/api/', '/session/', '/payments/', '/dev/', '/verify-email', '/reset-password'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
