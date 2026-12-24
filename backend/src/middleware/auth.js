const prisma = require('../config/prisma');
const { verifyAccessToken } = require('../utils/token');
const { UnauthorizedError } = require('../utils/errors');

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice('Bearer '.length).trim();
}

/**
 * Resolves a verified access token to the *current* user record. The role and
 * active flag are read from the database on every request (not trusted from the
 * token), so deactivating an account or changing a role takes effect immediately
 * instead of lingering until the 15-minute access token expires.
 */
async function resolveUser(token) {
  const payload = verifyAccessToken(token);
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: { id: true, name: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) return null;
  return { id: user.id, name: user.name, role: user.role };
}

/**
 * Verifies the Bearer access token on the Authorization header and attaches
 * the current user ({ id, role }) to req.user.
 */
async function authenticate(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return next(new UnauthorizedError('Missing or malformed Authorization header'));
  }

  try {
    const user = await resolveUser(token);
    if (!user) return next(new UnauthorizedError('Account is no longer available'));
    req.user = user;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Access token expired'));
    }
    if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
      return next(new UnauthorizedError('Invalid access token'));
    }
    return next(err); // genuine failure (e.g. database down) — surfaces as 500, not a bogus 401
  }
}

/**
 * Optional auth: attaches req.user if a valid token is present, but does not
 * reject the request if it's missing. Useful for endpoints with public +
 * personalized views (e.g. business idea listing with bookmark flags).
 */
async function attachUserIfPresent(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) return next();

  try {
    const user = await resolveUser(token);
    if (user) req.user = user;
  } catch (err) {
    // Invalid/expired tokens are treated as anonymous; real failures are not swallowed.
    if (!['TokenExpiredError', 'JsonWebTokenError', 'NotBeforeError'].includes(err.name)) return next(err);
  }
  return next();
}

module.exports = { authenticate, attachUserIfPresent };
