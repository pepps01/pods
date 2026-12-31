/** The public address of the web app (no trailing slash). Set SITE_URL on the host. */
export const SITE_URL = (process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

export const SITE_NAME = 'Pods';
export const SITE_DESCRIPTION =
  'Read stories in short, swipeable segments, follow your favourite writers, and support them with tips or pay for the stories you love.';
