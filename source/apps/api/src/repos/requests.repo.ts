import { many, one, query, type Queryable } from '../db/pool.js';
import type { RequestCategory, RequestStatus, Urgency } from '@sambhal/types';

export type RequestRow = {
  id: string;
  circle_id: string;
  raised_by: string;
  category: RequestCategory;
  body: string;
  urgency: Urgency;
  wanted_by: string | null;
  status: RequestStatus;
  assigned_to: string | null;
  created_at: Date;
  updated_at: Date;
};

export const create = (
  r: { circleId: string; raisedBy: string; category: RequestCategory; body: string; urgency: Urgency; wantedBy?: Date },
  c?: Queryable,
) =>
  one<RequestRow>(
    `insert into requests (circle_id, raised_by, category, body, urgency, wanted_by)
     values ($1,$2,$3,$4,$5,$6) returning *`,
    [r.circleId, r.raisedBy, r.category, r.body, r.urgency, r.wantedBy ?? null],
    c,
  );

export const byId = (id: string, c?: Queryable) =>
  one<RequestRow & { raised_by_name: string; assigned_name: string | null }>(
    `select r.*, u.full_name as raised_by_name, a.full_name as assigned_name
       from requests r
       join users u on u.id = r.raised_by
       left join users a on a.id = r.assigned_to
      where r.id = $1`,
    [id],
    c,
  );

export const listFor = (circleId: string, includeDone: boolean, c?: Queryable) =>
  many<RequestRow & { raised_by_name: string; latest_note: string | null }>(
    `select r.*, u.full_name as raised_by_name,
            (select e.note from request_events e
              where e.request_id = r.id and e.note is not null order by e.at desc limit 1) as latest_note
       from requests r join users u on u.id = r.raised_by
      where r.circle_id = $1 ${includeDone ? '' : "and r.status not in ('done','cancelled')"}
      order by r.created_at desc`,
    [circleId],
    c,
  );

export const setStatus = (
  id: string,
  patch: { status: RequestStatus; assignedTo?: string | null },
  c?: Queryable,
) =>
  one<RequestRow>(
    `update requests set status = $2,
            assigned_to = case when $3::boolean then $4::uuid else assigned_to end
      where id = $1 returning *`,
    [id, patch.status, patch.assignedTo !== undefined, patch.assignedTo ?? null],
    c,
  );

export const addEvent = (
  e: { requestId: string; status: string; note?: string; actorId?: string },
  c?: Queryable,
) =>
  query(
    'insert into request_events (request_id, status, note, actor_id) values ($1,$2,$3,$4)',
    [e.requestId, e.status, e.note ?? null, e.actorId ?? null],
    c,
  );

export const events = (requestId: string, c?: Queryable) =>
  many<{ at: Date; status: string; note: string | null }>(
    'select at, status, note from request_events where request_id = $1 order by at',
    [requestId],
    c,
  );

export const attachMedia = (requestId: string, mediaIds: string[], c?: Queryable) =>
  query(
    `insert into request_media (request_id, media_id)
     select $1, m from unnest($2::uuid[]) as t(m) on conflict do nothing`,
    [requestId, mediaIds],
    c,
  );

export const openCount = (circleId: string, c?: Queryable) =>
  one<{ count: number }>(
    `select count(*)::int as count from requests
      where circle_id = $1 and status not in ('done','cancelled')`,
    [circleId],
    c,
  );
