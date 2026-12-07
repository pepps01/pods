import type { NextConfig } from 'next';

const API_URL = process.env.API_URL ?? 'http://localhost:4000/api/v1';

const config: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  // The browser talks to the API through the web origin, so auth cookies are first-party
  // and no CORS is needed. Server components call API_URL directly.
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${API_URL}/:path*` }];
  },
};

export default config;
