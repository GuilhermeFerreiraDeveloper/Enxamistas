/** @type {import('next').NextConfig} */
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api').replace(/\/+$/, '');
const apiOrigin = apiBaseUrl.replace(/\/api$/i, '');
const storageOrigin = (() => {
  try { return new URL(process.env.STORAGE_ENDPOINT || '').origin; } catch { return ''; }
})();
const socketOrigin = apiOrigin.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
const connectSources = ["'self'", apiOrigin, socketOrigin, storageOrigin].filter(Boolean).join(' ');
const productionHeaders = process.env.NODE_ENV === 'production'
  ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
  : [];
const upgradeInsecureRequests = process.env.NODE_ENV === 'production' ? '; upgrade-insecure-requests' : '';

const nextConfig = {
  transpilePackages: ['@enxamistas/shared'],
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...productionHeaders,
        { key: 'Content-Security-Policy', value: `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data: https:; connect-src ${connectSources}; frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com; form-action 'self'${upgradeInsecureRequests}` },
      ],
    }];
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
}

module.exports = nextConfig
