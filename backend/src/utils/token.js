const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config/env');

function signAccessToken(payload) {
  return jwt.sign(payload, config.jwt.accessSecret, { expiresIn: config.jwt.accessExpiry });
}

/**
 * Refresh tokens carry a unique `jti`. Without it, two tokens signed for the
 * same user within the same second are byte-identical and violate the unique
 * constraint on refresh_tokens.token (login would fail with a 409).
 */
function signRefreshToken(payload) {
  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiry,
    jwtid: generateTokenId(),
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.accessSecret);
}

function verifyRefreshToken(token) {
  return jwt.verify(token, config.jwt.refreshSecret);
}

/** SHA-256 hex digest. Refresh tokens are stored only as this hash, never in raw form. */
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Expiry (as a Date) encoded in a signed JWT, so the DB row always matches the token. */
function getTokenExpiry(token) {
  const { exp } = jwt.decode(token);
  return new Date(exp * 1000);
}

/** Generates a high-entropy opaque token id stored alongside the refresh JWT, for revocation tracking. */
function generateTokenId() {
  return crypto.randomUUID();
}

module.exports = {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  generateTokenId,
  hashToken,
  getTokenExpiry,
};
