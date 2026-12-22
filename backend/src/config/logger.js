const winston = require('winston');
const config = require('../config/env');

const logger = winston.createLogger({
  level: config.isProduction ? 'info' : 'debug',
  // Keep test output readable; set TEST_LOGS=1 to see server logs while debugging a test.
  silent: config.env === 'test' && !process.env.TEST_LOGS,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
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
