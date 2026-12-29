import type { RequestHandler } from 'express';
import type { Request } from 'express';
import { config } from '../config.js';
import { rateLimited } from '../lib/errors.js';

/** The visitor, not the proxy in front of us. */
export const clientIp = (req: Request): string =>
  (config.CLIENT_IP_HEADER && req.header(config.CLIENT_IP_HEADER)) || req.ip || 'unknown';

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

/**
 * In-process limiter, which is correct for one API instance and the honest
 * starting point before a host is chosen. Swap the Map for Redis when the API
 * runs on more than one node — the call sites do not change.
 */
export function rateLimit(opts: { windowSec: number; max: number; key: (req: any) => string }): RequestHandler {
  return (req, _res, next) => {
    const now = Date.now();
    const key = opts.key(req);
    const bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowSec * 1000 });
      return next();
    }
    if (bucket.count >= opts.max) {
      return next(rateLimited(Math.ceil((bucket.resetAt - now) / 1000)));
    }
    bucket.count += 1;
    next();
  };
}

export const resetRateLimits = (): void => buckets.clear();

// Keep the map from growing without bound in a long-lived process.
const sweep = setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}, 60_000);
sweep.unref();
