import { many, one, query, type Queryable } from '../db/pool.js';
import type { ServiceArea, TaskStatus } from '@sambhal/types';

/* -------------------------------------------------------- appointments */

export const upcomingAppointments = (circleId: string, limit = 10, c?: Queryable) =>
  many(
    `select a.*, e.full_name as escort_name
       from appointments a left join users e on e.id = a.escort_user
      where a.circle_id = $1 and a.status = 'scheduled' and a.scheduled_for >= now() - interval '2 hours'
      order by a.scheduled_for limit $2`,
    [circleId, limit],
    c,
  );

/** Visits whose time has passed but nobody has closed: the coordinator still owes the family a summary. */
export const unfinishedAppointments = (circleId: string, limit = 10, c?: Queryable) =>
  many(
    `select a.*, e.full_name as escort_name
       from appointments a left join users e on e.id = a.escort_user
      where a.circle_id = $1 and a.status = 'scheduled' and a.scheduled_for < now() - interval '2 hours'
      order by a.scheduled_for desc limit $2`,
    [circleId, limit],
    c,
  );

export const pastAppointments = (circleId: string, limit = 5, c?: Queryable) =>
  many(
    `select a.*, e.full_name as escort_name
       from appointments a left join users e on e.id = a.escort_user
      where a.circle_id = $1 and a.status in ('done','missed')
      order by a.scheduled_for desc limit $2`,
    [circleId, limit],
    c,
  );

export const createAppointment = (
  a: {
    circleId: string; kind: string; title: string; clinician?: string; facility?: string;
    scheduledFor: Date; escortUser?: string; transport?: string; createdBy: string;
  },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into appointments (circle_id, kind, title, clinician, facility, scheduled_for, escort_user, transport, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [a.circleId, a.kind, a.title, a.clinician ?? null, a.facility ?? null, a.scheduledFor, a.escortUser ?? null, a.transport ?? null, a.createdBy],
    c,
  );

export const appointmentById = (id: string, c?: Queryable) =>
  one<{ id: string; circle_id: string; status: string }>(
    'select id, circle_id, status from appointments where id = $1', [id], c);

export const completeAppointment = (id: string, summary: string, documentId: string | null, c?: Queryable) =>
  one<{ id: string; circle_id: string; title: string }>(
    `update appointments set status = 'done', summary = $2, document_id = $3
      where id = $1 and status = 'scheduled' returning id, circle_id, title`,
    [id, summary, documentId],
    c,
  );

/* --------------------------------------------------------- medications */

export const activeMedications = (circleId: string, c?: Queryable) =>
  many<{ id: string; name: string; dose: string; schedule: { time: string; label?: string }[] }>(
    `select id, name, dose, schedule from medications
      where circle_id = $1 and (ended_on is null or ended_on >= current_date) order by name`,
    [circleId],
    c,
  );

export const dosesBetween = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  many<{ medication_id: string; due_at: Date; taken_at: Date | null }>(
    `select l.medication_id, l.due_at, l.taken_at
       from medication_logs l join medications m on m.id = l.medication_id
      where m.circle_id = $1 and l.due_at >= $2 and l.due_at < $3
      order by l.due_at`,
    [circleId, from, to],
    c,
  );

export const adherence = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  one<{ due: number; taken: number }>(
    `select count(*)::int as due, count(l.taken_at)::int as taken
       from medication_logs l join medications m on m.id = l.medication_id
      where m.circle_id = $1 and l.due_at >= $2 and l.due_at < $3`,
    [circleId, from, to],
    c,
  );

export const logDose = (medicationId: string, dueAt: Date, takenAt: Date | null, source: string, c?: Queryable) =>
  one<{ id: string }>(
    `insert into medication_logs (medication_id, due_at, taken_at, source)
     values ($1,$2,$3,$4)
     on conflict (medication_id, due_at) do update set taken_at = excluded.taken_at, source = excluded.source
     returning id`,
    [medicationId, dueAt, takenAt, source],
    c,
  );

export const medicationCircle = (medicationId: string, c?: Queryable) =>
  one<{ circle_id: string; name: string }>('select circle_id, name from medications where id = $1', [medicationId], c);

/* -------------------------------------------------------------- vitals */

export const latestVitals = (circleId: string, limit = 1, c?: Queryable) =>
  many(`select * from vitals where circle_id = $1 order by measured_at desc limit $2`, [circleId, limit], c);

export const vitalsAverage = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  one<{ systolic: number | null; diastolic: number | null; weight_kg: number | null; fasting_sugar: number | null }>(
    `select round(avg(systolic))::int as systolic, round(avg(diastolic))::int as diastolic,
            round(avg(weight_kg),1) as weight_kg, round(avg(fasting_sugar))::int as fasting_sugar
       from vitals where circle_id = $1 and measured_at >= $2 and measured_at < $3`,
    [circleId, from, to],
    c,
  );

export const createVitals = (
  v: { circleId: string; measuredAt?: Date; systolic?: number; diastolic?: number; pulse?: number; weightKg?: number; fastingSugar?: number; note?: string; createdBy: string },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into vitals (circle_id, measured_at, systolic, diastolic, pulse, weight_kg, fasting_sugar, note, created_by)
     values ($1, coalesce($2, now()), $3,$4,$5,$6,$7,$8,$9) returning id`,
    [v.circleId, v.measuredAt ?? null, v.systolic ?? null, v.diastolic ?? null, v.pulse ?? null, v.weightKg ?? null, v.fastingSugar ?? null, v.note ?? null, v.createdBy],
    c,
  );

/* --------------------------------------------------------------- tasks */

export const tasksByArea = (circleId: string, area: ServiceArea, c?: Queryable) =>
  many(
    `select * from tasks where circle_id = $1 and area = $2
      order by (status = 'done'), due_on nulls last, created_at desc`,
    [circleId, area],
    c,
  );

export const openTaskCounts = (circleId: string, c?: Queryable) =>
  many<{ area: ServiceArea; open: number; needs_family: number; next_due: string | null }>(
    `select area,
            count(*) filter (where status not in ('done','cancelled'))::int as open,
            count(*) filter (where status = 'needs_family')::int as needs_family,
            min(due_on) filter (where status not in ('done','cancelled')) as next_due
       from tasks where circle_id = $1 group by area`,
    [circleId],
    c,
  );

export const taskById = (id: string, c?: Queryable) =>
  one<{ id: string; circle_id: string; area: ServiceArea; title: string; detail: string | null; status: TaskStatus }>(
    'select id, circle_id, area, title, status from tasks where id = $1',
    [id],
    c,
  );

export const createTask = (
  t: { circleId: string; area: ServiceArea; kind: string; title: string; detail?: string; dueOn?: Date | null; amountInr?: number; recurrence?: string; createdBy?: string },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into tasks (circle_id, area, kind, title, detail, due_on, amount_inr, recurrence, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [t.circleId, t.area, t.kind, t.title, t.detail ?? null, t.dueOn ?? null, t.amountInr ?? null, t.recurrence ?? null, t.createdBy ?? null],
    c,
  );

export const updateTask = (
  id: string,
  patch: { status?: TaskStatus; dueOn?: Date | null; detail?: string; receiptId?: string | null },
  c?: Queryable,
) =>
  one(
    `update tasks set
       status       = coalesce($2, status),
       due_on       = case when $3::boolean then $4::date else due_on end,
       detail       = coalesce($5, detail),
       receipt_id   = case when $6::boolean then $7::uuid else receipt_id end,
       completed_at = case when $2 = 'done' then now() else completed_at end
     where id = $1 returning *`,
    [
      id,
      patch.status ?? null,
      patch.dueOn !== undefined, patch.dueOn ?? null,
      patch.detail ?? null,
      patch.receiptId !== undefined, patch.receiptId ?? null,
    ],
    c,
  );

export const tasksDoneBetween = (circleId: string, from: Date, to: Date, c?: Queryable) =>
  one<{ count: number }>(
    `select count(*)::int as count from tasks
      where circle_id = $1 and completed_at >= $2 and completed_at < $3`,
    [circleId, from, to],
    c,
  );

/** The staff worklist. Amounts stay out of it: money figures are for the family. */
export const worklist = (circleId: string, c?: Queryable) =>
  many(
    `select id, area, kind, title, detail, due_on, status, recurrence, completed_at
       from tasks
      where circle_id = $1
        and (status not in ('done','cancelled') or completed_at > now() - interval '7 days')
      order by (status in ('done','cancelled')), due_on nulls last, created_at desc`,
    [circleId],
    c,
  );

/** Recurring tasks whose next instance is due — the engine that fills the care screens. */
export const recurringDue = (c?: Queryable) =>
  many<{ id: string; circle_id: string; area: ServiceArea; kind: string; title: string; recurrence: string; due_on: string; amount_inr: number | null }>(
    `select id, circle_id, area, kind, title, recurrence, due_on, amount_inr
       from tasks
      where recurrence is not null and status = 'done'
        and not exists (
          select 1 from tasks t2
           where t2.circle_id = tasks.circle_id and t2.kind = tasks.kind
             and t2.status not in ('done','cancelled'))`,
    [],
    c,
  );

/* ------------------------------------------------- safety and the house */

export const latestAudit = (circleId: string, c?: Queryable) =>
  one<{ id: string; scored_on: string; score: number; findings: { item: string; done: boolean; note?: string }[]; next_due_on: string | null }>(
    'select id, scored_on, score, findings, next_due_on from safety_audits where circle_id = $1 order by scored_on desc limit 1',
    [circleId],
    c,
  );

export const auditHistory = (circleId: string, limit = 4, c?: Queryable) =>
  many<{ scored_on: string; score: number }>(
    'select scored_on, score from safety_audits where circle_id = $1 order by scored_on desc limit $2',
    [circleId, limit],
    c,
  );

export const devicesFor = (circleId: string, c?: Queryable) =>
  many('select * from devices where circle_id = $1 order by kind, label', [circleId], c);

export const policies = (circleId: string, c?: Queryable) =>
  many('select * from insurance_policies where circle_id = $1 and active order by premium_due_on nulls last', [circleId], c);

export const tieups = (circleId: string, c?: Queryable) =>
  many('select * from hospital_tieups where circle_id = $1 order by position, distance_km', [circleId], c);

export const contacts = (circleId: string, c?: Queryable) =>
  many('select * from emergency_contacts where circle_id = $1 order by call_order', [circleId], c);

export const scamReports = (circleId: string, limit = 5, c?: Queryable) =>
  many('select * from scam_reports where circle_id = $1 order by happened_on desc limit $2', [circleId, limit], c);
