import type { RequestHandler } from 'express';
import { one, query } from '../db/pool.js';

/**
 * Family writes made offline replay when the phone reconnects. The client sends
 * the same Idempotency-Key it generated at the time, and a replay returns the
 * original response instead of creating a second request or a second message.
 */
export const idempotent: RequestHandler = (req, res, next) => {
  const key = req.header('idempotency-key');
  if (!key || !req.actor) return next();

  const scoped = `${req.actor.id}:${req.method}:${req.path}:${key}`;

  one<{ response: unknown; status_code: number }>(
    'select response, status_code from idempotency_keys where key = $1',
    [scoped],
  )
    .then((hit) => {
      if (hit) {
        res.setHeader('Idempotent-Replay', 'true');
        res.status(hit.status_code).json(hit.response);
        return;
      }
      const send = res.json.bind(res);
      res.json = (body: unknown) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          query(
            `insert into idempotency_keys (key, user_id, route, response, status_code)
             values ($1, $2, $3, $4, $5) on conflict (key) do nothing`,
            [scoped, req.actor!.id, `${req.method} ${req.path}`, JSON.stringify(body), res.statusCode],
          ).catch(() => undefined);
        }
        return send(body);
      };
      next();
    })
    .catch(next);
};
