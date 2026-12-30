import type { NextConfig } from 'next';

// The content security policy of pages needs a nonce per response and is set in proxy.ts; HSTS depends on run-time settings and is set there too.
const commonHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
  // Keeps windows opened by or opening the site from reaching into it.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const apiHeaders = [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" }];

const privateHeaders = [
  { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || '.next',
  reactStrictMode: true,
  devIndicators: false,
  // The container image uses the standalone server; "next start" does not work with it, so it is opt-in.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  // The tracer follows run-time paths too far. Records, secrets and live details must never end up in a build.
  outputFileTracingExcludes: { '/**': ['./data/**', './tmp/**', './deploy/**', './docs/**', './.env*', './README.md', './config/data-processing.json', './config/data-processing.??.json', './config/github-app.json'] },
  // No page uses the image optimizer; without this its public endpoint would resize images for anyone.
  images: { unoptimized: true },
  async headers() {
    return [
      { source: '/:path*', headers: commonHeaders },
      { source: '/katilim', headers: privateHeaders },
      { source: '/participate', headers: privateHeaders },
      { source: '/:locale/participate', headers: privateHeaders },
      { source: '/api/:path*', headers: [...privateHeaders, ...apiHeaders] },
    ];
  },
};

export default nextConfig;
