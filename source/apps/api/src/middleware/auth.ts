import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { Role } from '@sambhal/types';
import { verifyAccessToken } from '../lib/jwt.js';
import { notAMember, roleForbidden, tokenExpired, unauthenticated } from '../lib/errors.js';
import { one } from '../db/pool.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      actor?: { id: string; staff: boolean };
      circle?: { id: string; role: Role; timezone: string; elderName: string };
    }
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) return next(unauthenticated());
  const claims = verifyAccessToken(header.slice(7).trim());
  if (claims === 'expired') return next(tokenExpired());
  if (!claims) return next(unauthenticated('That session is not valid.'));
  req.actor = { id: claims.sub, staff: claims.staff };
  next();
};

/**
 * Resolve :circleId and check membership **against the database**, not against the
 * token. A member removed two minutes ago must lose access on their next request,
 * not when their access token happens to expire.
 */
export function requireCircle(...allowed: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const circleId = req.params.circleId ?? req.params.id;
    if (!req.actor) return next(unauthenticated());
    if (!circleId) return next(notAMember());

    one<{ role: Role; timezone: string; elder_name: string }>(
      `select m.role, c.timezone, c.elder_name
         from circle_members m
         join care_circles c on c.id = m.circle_id
         join users u on u.id = m.user_id and u.disabled_at is null
        where m.circle_id = $1 and m.user_id = $2 and m.revoked_at is null`,
      [circleId, req.actor.id],
    )
      .then((row) => {
        if (!row) return next(notAMember());
        if (allowed.length && !allowed.includes(row.role)) {
          return next(roleForbidden(messageFor(row.role)));
        }
        req.circle = {
          id: circleId,
          role: row.role,
          timezone: row.timezone,
          elderName: row.elder_name,
        };
        next();
      })
      .catch(next);
  };
}

function messageFor(role: Role): string {
  if (role === 'elder') return 'This part of the app is for the family, not for this device.';
  if (role === 'member') return 'Only the account owner can change this.';
  if (role === 'coordinator' || role === 'desk') return 'Staff accounts cannot read this.';
  return 'Your role does not have access to this.';
}

/** The desk may act on any circle, but only while an incident there is open. */
export const requireStaff: RequestHandler = (req, _res, next) => {
  if (!req.actor) return next(unauthenticated());
  if (!req.actor.staff) return next(roleForbidden('This endpoint is for Sambhal staff.'));
  next();
};

/**
 * For detail endpoints reached by entity id rather than circle id
 * (/updates/:id, /documents/:id). Resolves the circle from the row, then checks
 * membership the same way requireCircle does.
 */
export async function assertMember(userId: string, circleId: string, allowed?: Role[]): Promise<Role> {
  const row = await one<{ role: Role }>(
    `select m.role from circle_members m join users u on u.id = m.user_id and u.disabled_at is null
      where m.circle_id = $1 and m.user_id = $2 and m.revoked_at is null`,
    [circleId, userId],
  );
  if (!row) throw notAMember();
  if (allowed?.length && !allowed.includes(row.role)) throw roleForbidden(messageFor(row.role));
  return row.role;
}
