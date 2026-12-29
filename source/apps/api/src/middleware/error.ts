import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ApiError } from '../lib/errors.js';
import { logger } from '../logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'No such endpoint.' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) {
    if (err.retryAfterSec) res.setHeader('Retry-After', String(err.retryAfterSec));
    res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
    });
    return;
  }

  // Unique-violation on a partial index is how "one open incident per circle" and
  // "one active subscription" are enforced; surface it as a conflict, not a 500.
  const pgCode = (err as { code?: string }).code;
  if (pgCode === '23505') {
    res.status(409).json({ error: { code: 'conflict', message: 'That already exists.' } });
    return;
  }
  if (pgCode === '23503') {
    res.status(422).json({ error: { code: 'invalid', message: 'That refers to something which does not exist.' } });
    return;
  }

  logger.error({ err, path: req.path, actor: req.actor?.id }, 'unhandled error');
  if (process.env.NODE_ENV === 'test' && process.env.DEBUG_ERRORS) console.error('[api error]', req.method, req.path, err);
  res.status(500).json({
    error: { code: 'internal', message: 'Something went wrong at our end. It has been logged.' },
  });
};
