import type { NextConfig } from 'next';

/**
 * Board paintings and art are big and rarely change. A day of browser cache (then a quiet background
 * refresh for a week) means a returning player, or a switch back to a map seen earlier, never waits on
 * the network. The files keep their names when replaced, so this stays short rather than immutable.
 */
const ART_CACHE = 'public, max-age=86400, stale-while-revalidate=604800';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: '/board/:path*', headers: [{ key: 'Cache-Control', value: ART_CACHE }] },
      { source: '/art/:path*', headers: [{ key: 'Cache-Control', value: ART_CACHE }] },
    ];
  },
};

export default nextConfig;
