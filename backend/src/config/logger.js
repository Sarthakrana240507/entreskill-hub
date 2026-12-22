const winston = require('winston');
const config = require('../config/env');

// Scrub credentials from anything that reaches the logs (error messages, stacks,
// Prisma query dumps): JWTs, bcrypt hashes and "Bearer ..." header values.
const SENSITIVE_PATTERNS = [
  [/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '[REDACTED_JWT]'],
  [/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g, '[REDACTED_HASH]'],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[REDACTED]'],
  [/("?(?:password|passwordHash|currentPassword|newPassword|refreshToken|accessToken|tokenHash)"?\s*[:=]\s*)("[^"]*"|'[^']*')/gi, '$1"[REDACTED]"'],
];

function redact(value) {
  if (typeof value !== 'string') return value;
  return SENSITIVE_PATTERNS.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value);
}

const redactFormat = winston.format((info) => {
  info.message = redact(info.message);
  if (info.stack) info.stack = redact(info.stack);
  return info;
});

const logger = winston.createLogger({
  level: config.isProduction ? 'info' : 'debug',
  // Keep test output readable; set TEST_LOGS=1 to see server logs while debugging a test.
  silent: config.env === 'test' && !process.env.TEST_LOGS,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    redactFormat(),
    config.isProduction ? winston.format.json() : winston.format.combine(
      winston.format.colorize(),
      winston.format.printf(({ timestamp, level, message, stack }) => {
        return `${timestamp} [${level}]: ${stack || message}`;
      })
    )
  ),
  transports: [new winston.transports.Console()],
});

module.exports = logger;
module.exports.redact = redact;
