import { many, one, query, type Queryable } from '../db/pool.js';

export const subscription = (circleId: string, c?: Queryable) =>
  one<{ plan_code: string; name: string; monthly_inr: number | null; billing_ccy: string; renews_on: string | null; features: string[] }>(
    `select s.plan_code, p.name, p.monthly_inr, s.billing_ccy, s.renews_on, p.features
       from subscriptions s join plans p on p.code = s.plan_code
      where s.circle_id = $1 and s.ended_on is null`,
    [circleId],
    c,
  );

export const allPlans = (c?: Queryable) =>
  many<{ code: string; name: string; monthly_inr: number | null; features: string[] }>(
    'select code, name, monthly_inr, features from plans order by position',
    [],
    c,
  );

export const setPlan = (circleId: string, planCode: string, c?: Queryable) =>
  query(
    `with closed as (
       update subscriptions set ended_on = current_date
        where circle_id = $1 and ended_on is null and plan_code <> $2)
     insert into subscriptions (circle_id, plan_code)
     select $1, $2
      where not exists (select 1 from subscriptions where circle_id = $1 and ended_on is null and plan_code = $2)`,
    [circleId, planCode],
    c,
  );

export const invoices = (circleId: string, limit = 12, c?: Queryable) =>
  many('select * from invoices where circle_id = $1 order by issued_on desc limit $2', [circleId, limit], c);

/* ------------------------------------------------------------- reports */

export const reportFor = (circleId: string, month: string, c?: Queryable) =>
  one<{
    id: string; month: string; narrative: string; stats: Record<string, number>;
    recommendations: string[]; published_at: Date | null; pdf_media_id: string | null;
  }>(
    'select * from reports where circle_id = $1 and month = $2::date',
    [circleId, month],
    c,
  );

export const latestPublished = (circleId: string, c?: Queryable) =>
  one<{ id: string; month: string; stats: Record<string, number>; published_at: Date }>(
    'select id, month, stats, published_at from reports where circle_id = $1 and published_at is not null order by month desc limit 1',
    [circleId],
    c,
  );

export const upsertDraft = (
  r: { circleId: string; month: string; narrative: string; stats: Record<string, unknown>; recommendations: string[] },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into reports (circle_id, month, narrative, stats, recommendations)
     values ($1,$2::date,$3,$4,$5)
     on conflict (circle_id, month) do update
       set narrative = excluded.narrative, stats = excluded.stats, recommendations = excluded.recommendations
     where reports.published_at is null
     returning id`,
    [r.circleId, r.month, r.narrative, JSON.stringify(r.stats), JSON.stringify(r.recommendations)],
    c,
  );

export const publish = (id: string, byUserId: string, c?: Queryable) =>
  one<{ id: string; circle_id: string; month: string }>(
    'update reports set published_at = now(), published_by = $2 where id = $1 and published_at is null returning id, circle_id, month',
    [id, byUserId],
    c,
  );

export const listMonths = (circleId: string, c?: Queryable) =>
  many<{ month: string; published_at: Date | null }>(
    'select month, published_at from reports where circle_id = $1 order by month desc limit 24',
    [circleId],
    c,
  );

/* ------------------------------------------------------- call bookings */

export const nextBooking = (circleId: string, c?: Queryable) =>
  one<{ id: string; slot_start: Date; slot_end: Date; room_url: string | null }>(
    `select id, slot_start, slot_end, room_url from call_bookings
      where circle_id = $1 and status = 'booked' and slot_start > now()
      order by slot_start limit 1`,
    [circleId],
    c,
  );

export const book = (b: { circleId: string; bookedBy: string; start: Date; end: Date }, c?: Queryable) =>
  one<{ id: string; slot_start: Date; slot_end: Date }>(
    'insert into call_bookings (circle_id, booked_by, slot_start, slot_end) values ($1,$2,$3,$4) returning id, slot_start, slot_end',
    [b.circleId, b.bookedBy, b.start, b.end],
    c,
  );

export const bookingsBetween = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  many<{ slot_start: Date }>(
    `select slot_start from call_bookings
      where circle_id = $1 and slot_start >= $2 and slot_start < $3 and status = 'booked'`,
    [circleId, from, to],
    c,
  );

export const countUpdates = (circleId: string, kinds: string[], from: Date, to: Date, c?: Queryable) =>
  one<{ count: number }>(
    `select count(*)::int as count from updates
      where circle_id = $1 and kind = any($2::text[]) and occurred_at >= $3 and occurred_at < $4
        and superseded_by is null`,
    [circleId, kinds, from, to],
    c,
  );
