const rateLimit = require('express-rate-limit');
const config = require('../config/env');

const rateLimited = (message) => ({ success: false, error: { code: 'RATE_LIMITED', message } });

// General API limiter — generous, just guards against runaway clients/abuse.
const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimited('Too many requests. Please slow down and try again shortly.'),
});

// Brute-force protection for POST /auth/login. Only FAILED attempts count, so normal
// users who log in successfully are never locked out by their own activity.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.rateLimit.loginMax,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimited('Too many failed login attempts. Please try again in a few minutes.'),
});

// Limits account-creation spam from a single IP.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: config.rateLimit.registerMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimited('Too many accounts created from this address. Please try again later.'),
});

module.exports = { apiLimiter, loginLimiter, registerLimiter };
