import pino from 'pino';
import { config } from './config.js';

/**
 * Identifiers only. Phone numbers, names, notes and anything else about a family
 * never go to the log, here or in Sentry.
 */
export const logger = pino({
  level: config.isTest ? 'silent' : config.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization', 'req.headers.cookie',
      'phone_e164', '*.phone_e164', 'code', '*.code',
      'refresh_token', '*.refresh_token', 'body', '*.body',
    ],
    censor: '[redacted]',
  },
  transport: config.isProd ? undefined : { target: 'pino/file', options: { destination: 1 } },
});
