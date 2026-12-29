import { many, one, query, type Queryable } from '../db/pool.js';

/** Reads for the admin panel. They cross every family, so only admin routes may use them. */

const LIVE = "('open','on_site','hospital')";
const OPEN_REQUEST = "('received','assigned','in_progress','needs_family')";
const OPEN_TASK = "('open','scheduled','in_progress','needs_family')";

const FAMILY = `
  select c.id, c.elder_name, c.city, c.status, c.created_at,
         o.full_name as owner_name, o.phone_e164 as owner_phone,
         k.id as coordinator_id, k.full_name as coordinator_name,
         s.plan_code, p.name as plan_name,
         (select count(*) from requests r where r.circle_id = c.id and r.status in ${OPEN_REQUEST}) as open_requests,
         (select count(*) from tasks t where t.circle_id = c.id and t.status in ${OPEN_TASK}
             and t.due_on < (now() at time zone c.timezone)::date) as overdue_tasks,
         (select i.id from incidents i where i.circle_id = c.id and i.status in ${LIVE} limit 1) as incident_id
    from care_circles c
    left join circle_members om on om.circle_id = c.id and om.role = 'owner' and om.revoked_at is null
    left join users o on o.id = om.user_id
    left join coordinator_assignments a on a.circle_id = c.id and a.ended_at is null
    left join users k on k.id = a.user_id
    left join subscriptions s on s.circle_id = c.id and s.ended_on is null
    left join plans p on p.code = s.plan_code`;

export const families = () => many(`${FAMILY} order by (c.status = 'ended'), lower(c.elder_name), c.id`);
export const family = (id: string) => one(`${FAMILY} where c.id = $1`, [id]);

export const circle = (id: string) => one(`
  select c.elder_dob, c.address, c.timezone, s.billing_ccy, s.started_on as plan_started_on, s.renews_on
    from care_circles c left join subscriptions s on s.circle_id = c.id and s.ended_on is null where c.id = $1`, [id]);

export const overview = () => one(`
  select (select count(*) from care_circles where status = 'active') as active_families,
         (select count(*) from users where is_staff and disabled_at is null) as active_staff,
         (select count(*) from requests r join care_circles c on c.id = r.circle_id
           where r.status in ${OPEN_REQUEST} and c.status <> 'ended') as open_requests,
         (select count(*) from incidents where status in ${LIVE}) as live_incidents`);

export const requests = (open: boolean) => many(`
  select r.id, r.circle_id, c.elder_name, r.category, r.body, r.urgency, r.status, r.wanted_by,
         r.created_at, r.updated_at, u.full_name as raised_by, k.full_name as coordinator_name,
         (select e.note from request_events e where e.request_id = r.id and e.note is not null order by e.at desc limit 1) as latest_note
    from requests r
    join care_circles c on c.id = r.circle_id
    join users u on u.id = r.raised_by
    left join coordinator_assignments a on a.circle_id = c.id and a.ended_at is null
    left join users k on k.id = a.user_id
   where (r.status in ${OPEN_REQUEST}) = $1
   order by case r.urgency when 'urgent' then 0 when 'soon' then 1 else 2 end, r.created_at desc
   limit 200`, [open]);

export const incidents = (circleId?: string) => many(`
  select i.id, i.circle_id, c.elder_name, c.city, i.opened_at, i.source, i.status, i.acknowledged_at,
         i.outcome, i.closed_at, o.full_name as opened_by, k.full_name as acknowledged_by,
         coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'event', e.event, 'actor', e.actor,
                    'detail', e.detail, 'by', eu.full_name) order by e.at, e.id)
                     from incident_events e left join users eu on eu.id = e.actor_id
                    where e.incident_id = i.id), '[]'::jsonb) as events
    from incidents i
    join care_circles c on c.id = i.circle_id
    join users o on o.id = i.opened_by
    left join users k on k.id = i.acknowledged_by
   where $1::uuid is null or i.circle_id = $1
   order by (i.status in ${LIVE}) desc, i.opened_at desc
   limit 100`, [circleId ?? null]);

export const staff = () => many(`
  select u.id, u.full_name, u.phone_e164, u.is_desk, u.is_admin, u.disabled_at, u.created_at,
         (select max(t.created_at) from refresh_tokens t where t.user_id = u.id) as last_active_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'elder_name', c.elder_name) order by c.elder_name)
                     from coordinator_assignments a join care_circles c on c.id = a.circle_id
                    where a.user_id = u.id and a.ended_at is null and c.status <> 'ended'), '[]'::jsonb) as families
    from users u
   where u.is_staff
   order by (u.disabled_at is not null), lower(u.full_name)`);

export const activity = (before?: number, circleId?: string) => many(`
  select l.id, l.at, l.action, l.entity, l.diff, l.circle_id, u.full_name as actor, c.elder_name
    from audit_log l
    left join users u on u.id = l.actor_id
    left join care_circles c on c.id = l.circle_id
   where ($1::bigint is null or l.id < $1) and ($2::uuid is null or l.circle_id = $2)
   order by l.id desc limit 50`, [before ?? null, circleId ?? null]);

/* --------------------------------------------------------- one family */

export const viewedRecently = async (actorId: string, circleId: string): Promise<boolean> => Boolean(await one(
  `select 1 from audit_log where actor_id = $1 and circle_id = $2 and action = 'admin.family.view'
      and at > now() - interval '15 minutes' limit 1`, [actorId, circleId]));

export const people = (id: string) => many(`
  select m.user_id, m.role, m.relationship, m.joined_at, u.full_name, u.phone_e164, u.timezone, u.locale,
         (select max(t.created_at) from refresh_tokens t where t.user_id = u.id) as last_active_at
    from circle_members m join users u on u.id = m.user_id
   where m.circle_id = $1 and m.revoked_at is null and m.role in ('owner','member','elder')
   order by case m.role when 'owner' then 0 when 'member' then 1 else 2 end, u.full_name`, [id]);

export const pendingInvites = (id: string) => many(`
  select id, full_name, phone_e164, role, relationship, created_at from invites
   where circle_id = $1 and accepted_at is null and revoked_at is null order by created_at`, [id]);

export const coordinatorHistory = (id: string) => many(`
  select u.full_name, a.started_at, a.ended_at from coordinator_assignments a
    join users u on u.id = a.user_id where a.circle_id = $1 order by a.started_at desc`, [id]);

export const tasks = (id: string) => many(`
  select id, area, kind, title, detail, due_on, status, amount_inr, completed_at from tasks
   where circle_id = $1 and status <> 'cancelled'
   order by (status = 'done'), due_on nulls last, created_at desc limit 100`, [id]);

export const familyRequests = (id: string) => many(`
  select r.id, r.category, r.body, r.urgency, r.status, r.created_at, u.full_name as raised_by
    from requests r join users u on u.id = r.raised_by where r.circle_id = $1 order by r.created_at desc limit 50`, [id]);

export const updates = (id: string) => many(`
  select p.id, p.kind, p.title, p.body, p.occurred_at, u.full_name as author
    from updates p join users u on u.id = p.created_by
   where p.circle_id = $1 and p.superseded_by is null order by p.occurred_at desc limit 40`, [id]);

export const appointments = (id: string) => many(`
  select id, kind, title, clinician, facility, scheduled_for, status, summary from appointments
   where circle_id = $1 order by scheduled_for desc limit 40`, [id]);

export const vitals = (id: string) => many(`
  select id, measured_at, systolic, diastolic, pulse, weight_kg, fasting_sugar, note from vitals
   where circle_id = $1 order by measured_at desc limit 20`, [id]);

export const medications = (id: string) => many(`
  select id, name, dose, schedule from medications where circle_id = $1 and ended_on is null order by name`, [id]);

export const invoices = (id: string) => many(`
  select id, period_start, period_end, amount_inr, amount_billed, billed_ccy, status, issued_on from invoices
   where circle_id = $1 order by issued_on desc limit 24`, [id]);

export const messages = (id: string) => many(`
  select m.id, m.body, (m.media_id is not null) as has_media, m.sent_at as created_at, u.full_name as sender, u.is_staff as from_staff
    from messages m join users u on u.id = m.sender_id
   where m.circle_id = $1 order by m.sent_at desc limit 60`, [id]);

export const reports = (id: string) => many(`
  select id, month, published_at, narrative from reports where circle_id = $1 order by month desc limit 12`, [id]);

export const plans = () => many('select code, name, monthly_inr from plans order by position');

/* -------------------------------------------------------------- writes */

export const isAdmin = async (userId: string): Promise<boolean> =>
  Boolean(await one('select 1 from users where id = $1 and is_admin and disabled_at is null', [userId]));

export const createCircle = (
  v: { elderName: string; dob?: string | null; city: string; address?: string | null }, c: Queryable,
) => one<{ id: string }>(
  'insert into care_circles (elder_name, elder_dob, city, address) values ($1,$2,$3,$4) returning id',
  [v.elderName, v.dob ?? null, v.city, v.address || null], c,
);

/** Only columns named here can be written; undefined leaves a column alone. */
export async function patch(
  table: 'care_circles' | 'users', id: string, values: Record<string, unknown>, c: Queryable,
): Promise<void> {
  const allowed = table === 'users' ? ['full_name', 'is_desk', 'is_admin', 'disabled_at'] : ['elder_name', 'elder_dob', 'city', 'address', 'status'];
  const keys = allowed.filter((k) => values[k] !== undefined);
  if (!keys.length) return;
  await query(`update ${table} set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [id, ...keys.map((k) => values[k])], c);
}

export async function setPlan(circleId: string, plan: string | null, ccy: string, c: Queryable): Promise<void> {
  await query('update subscriptions set ended_on = current_date where circle_id = $1 and ended_on is null', [circleId], c);
  if (plan) {
    await query(
      `insert into subscriptions (circle_id, plan_code, billing_ccy, renews_on)
       values ($1,$2,$3,(current_date + interval '1 month')::date)`, [circleId, plan, ccy], c,
    );
  }
}
