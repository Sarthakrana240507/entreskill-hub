require('dotenv').config();

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseTrustProxy(value, fallback) {
  if (value === undefined || value === '') return fallback;
  if (value === 'false') return false;
  if (value === 'true') return true;
  const hops = parseInt(value, 10);
  return Number.isNaN(hops) ? fallback : hops;
}

const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: parseInt(process.env.PORT || '5000', 10),
  apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:5000',

  // Number of reverse-proxy hops to trust for req.ip / rate limiting.
  // Render/Vercel/Heroku-style platforms sit behind exactly one proxy, so default
  // to 1 in production; override with TRUST_PROXY (a number, or "false").
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, process.env.NODE_ENV === 'production' ? 1 : false),

  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET', 'dev_access_secret_change_me_min_32_characters'),
    refreshSecret: required('JWT_REFRESH_SECRET', 'dev_refresh_secret_change_me_min_32_chars'),
    accessExpiry: process.env.JWT_ACCESS_EXPIRY || '15m',
    refreshExpiry: process.env.JWT_REFRESH_EXPIRY || '7d',
  },

  cors: {
    origins: (process.env.CORS_ORIGIN || 'http://localhost:3000').split(',').map((s) => s.trim()),
  },

  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
    // Per IP. A school or office shares one address, so this is sized for a whole room browsing at once.
    max: parseInt(process.env.RATE_LIMIT_MAX || '600', 10),
    // Failed login attempts allowed per IP per 15 min (successful logins don't count).
    loginMax: parseInt(process.env.AUTH_LOGIN_MAX || '10', 10),
    // Account creations allowed per IP per hour.
    registerMax: parseInt(process.env.AUTH_REGISTER_MAX || '20', 10),
  },

  // Swagger UI exposes the full API surface; off in production unless explicitly enabled.
  enableApiDocs: process.env.ENABLE_API_DOCS ? process.env.ENABLE_API_DOCS === 'true' : process.env.NODE_ENV !== 'production',
};

module.exports = config;
