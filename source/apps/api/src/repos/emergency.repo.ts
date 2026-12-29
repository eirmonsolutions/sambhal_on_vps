import { many, one, query, type Queryable } from '../db/pool.js';
import type { IncidentStatus } from '@sambhal/types';

export type IncidentRow = {
  id: string;
  circle_id: string;
  opened_at: Date;
  opened_by: string;
  source: string;
  severity: string;
  status: IncidentStatus | 'cancelled';
  acknowledged_at: Date | null;
  outcome: string | null;
  closed_at: Date | null;
};

const LIVE = `('open','on_site','hospital')`;

export const openFor = (circleId: string, c?: Queryable) =>
  one<IncidentRow>(`select * from incidents where circle_id = $1 and status in ${LIVE}`, [circleId], c);

export type LiveIncident = {
  id: string; circle_id: string; status: string; source: string; opened_at: Date;
  acknowledged_at: Date | null; elder_name: string; city: string; address: string | null;
};

/** Every live incident for the desk; only their own circles' for a coordinator. */
export const live = (userId: string, everyCircle: boolean, c?: Queryable) =>
  many<LiveIncident>(
    `select i.id, i.circle_id, i.status, i.source, i.opened_at, i.acknowledged_at,
            k.elder_name, k.city, k.address
       from incidents i join care_circles k on k.id = i.circle_id
      where i.status in ${LIVE}
        and ($2::boolean or exists (
          select 1 from circle_members m
           where m.circle_id = i.circle_id and m.user_id = $1
             and m.role in ('coordinator','desk') and m.revoked_at is null))
      order by (i.acknowledged_at is not null), i.opened_at`,
    [userId, everyCircle],
    c,
  );

export const byId = (id: string, c?: Queryable) =>
  one<IncidentRow>('select * from incidents where id = $1', [id], c);

export const create = (i: { circleId: string; openedBy: string; source: string }, c?: Queryable) =>
  one<IncidentRow>(
    'insert into incidents (circle_id, opened_by, source) values ($1,$2,$3) returning *',
    [i.circleId, i.openedBy, i.source],
    c,
  );

export const addEvent = (
  e: { incidentId: string; actor: string; actorId?: string | null; event: string; detail?: string },
  c?: Queryable,
) =>
  one<{ id: string; at: Date }>(
    'insert into incident_events (incident_id, actor, actor_id, event, detail) values ($1,$2,$3,$4,$5) returning id, at',
    [e.incidentId, e.actor, e.actorId ?? null, e.event, e.detail ?? null],
    c,
  );

export const events = (incidentId: string, c?: Queryable) =>
  many<{ id: string; at: Date; actor: string; event: string; detail: string | null }>(
    'select id, at, actor, event, detail from incident_events where incident_id = $1 order by at',
    [incidentId],
    c,
  );

export const acknowledge = (id: string, byUserId: string, c?: Queryable) =>
  one<IncidentRow>(
    `update incidents set acknowledged_at = coalesce(acknowledged_at, now()), acknowledged_by = coalesce(acknowledged_by, $2)
      where id = $1 returning *`,
    [id, byUserId],
    c,
  );

export const setStatus = (id: string, status: string, outcome: string | null, c?: Queryable) =>
  one<IncidentRow>(
    `update incidents set status = $2, outcome = coalesce($3, outcome),
            closed_at = case when $2 in ('resolved','cancelled') then now() else closed_at end
      where id = $1 returning *`,
    [id, status, outcome],
    c,
  );

export const history = (circleId: string, limit = 10, c?: Queryable) =>
  many<IncidentRow>(
    'select * from incidents where circle_id = $1 order by opened_at desc limit $2',
    [circleId, limit],
    c,
  );

export const countBetween = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  one<{ count: number }>(
    'select count(*)::int as count from incidents where circle_id = $1 and opened_at >= $2 and opened_at < $3',
    [circleId, from, to],
    c,
  );

/** Live incidents past their acknowledgement window — the escalation job reads this. */
export const unacknowledgedOlderThan = (seconds: number, c?: Queryable) =>
  many<IncidentRow>(
    `select * from incidents
      where status in ${LIVE} and acknowledged_at is null
        and opened_at < now() - make_interval(secs => $1)`,
    [seconds],
    c,
  );

export const hasEvent = (incidentId: string, event: string, c?: Queryable) =>
  one<{ exists: boolean }>(
    'select exists(select 1 from incident_events where incident_id = $1 and event = $2 and detail = $3) as exists',
    [incidentId, 'escalated', event],
    c,
  );

export const escalationMarked = (incidentId: string, stage: string, c?: Queryable) =>
  one<{ marked: boolean }>(
    `select exists(
        select 1 from incident_events
         where incident_id = $1 and event = 'escalated' and detail like $2) as marked`,
    [incidentId, `${stage}%`],
    c,
  );
