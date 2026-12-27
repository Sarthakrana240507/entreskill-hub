/** @type {import('next').NextConfig} */

// Where the browser may send requests besides this site: the API (its address is baked in at build time).
function apiOrigin() {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1').origin;
  } catch {
    return 'http://localhost:5000';
  }
}

const isProduction = process.env.NODE_ENV === 'production';
const api = apiOrigin();

// Content-Security-Policy. Its main job is to limit what an injected script could do: it cannot load code from
// another site, cannot send data to any server except this site and the API, and the page cannot be framed.
// Next.js writes small inline scripts and styles, so 'unsafe-inline' is still needed for them (a nonce-based policy
// would force every page to render on demand). 'unsafe-eval' is only for the development server's hot reload.
// The Google Fonts stylesheet and font files are the only third-party resources the app loads.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  `connect-src 'self' ${api}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Only when the API itself is https: a plain-http API (local development) would break.
  ...(isProduction && api.startsWith('https://') ? ['upgrade-insecure-requests'] : []),
].join('; ');

const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
