/**
 * Writes from the coordinator app and the 24/7 desk console.
 *
 * Everything the family reads is written here. Coordinators are scoped to the
 * circles assigned to them; the desk may act on any circle, but only on incidents.
 */
import { Router } from 'express';
import {
  CompleteAppointmentBody, CreateAppointmentBody, CreateTaskBody, CreateUpdateBody, CreateVitalsBody, IncidentEventBody, LogDoseBody,
  PublishReportBody, UpdateRequestBody, UpdateTaskBody,
} from '@sambhal/types';
import { handler, ok, parse } from '../lib/http.js';
import { assertMember, requireAuth, requireCircle, requireStaff } from '../middleware/auth.js';
import { badRequest, conflict, notFound, roleForbidden } from '../lib/errors.js';
import { tx } from '../db/pool.js';
import { monthKey } from '../lib/time.js';
import * as feedSvc from '../services/feed.service.js';
import * as emergencySvc from '../services/emergency.service.js';
import * as requestsSvc from '../services/requests.service.js';
import * as reportsSvc from '../services/reports.service.js';
import * as careRepo from '../repos/care.repo.js';
import * as requestsRepo from '../repos/requests.repo.js';
import * as emergencyRepo from '../repos/emergency.repo.js';
import * as circlesRepo from '../repos/circles.repo.js';
import * as usersRepo from '../repos/users.repo.js';
import * as audit from '../repos/audit.repo.js';
import { notifyFamily } from '../services/notify.service.js';

export const opsRoutes = Router();
opsRoutes.use(requireAuth, requireStaff);

const STAFF = ['coordinator', 'desk'] as const;

/** The coordinator's own queue: their circles, with what is outstanding in each. */
opsRoutes.get(
  '/ops/my-circles',
  handler(async (req, res) => {
    const circles = await import('../repos/users.repo.js').then((m) => m.circlesFor(req.actor!.id));
    const mine = circles.filter((c) => c.status !== 'ended' && (c.role === 'coordinator' || c.role === 'desk'));
    const withWork = await Promise.all(
      mine.map(async (c) => {
        const [counts, open, incident] = await Promise.all([
          careRepo.openTaskCounts(c.id),
          requestsRepo.openCount(c.id),
          emergencyRepo.openFor(c.id),
        ]);
        return {
          id: c.id,
          elder_name: c.elder_name,
          city: c.city,
          timezone: c.timezone,
          open_tasks: counts.reduce((n, a) => n + a.open, 0),
          needs_family: counts.reduce((n, a) => n + a.needs_family, 0),
          open_requests: open?.count ?? 0,
          incident: incident ? { id: incident.id, status: incident.status } : null,
        };
      }),
    );
    ok(res, { circles: withWork });
  }),
);

/** What needs a human right now. The desk sees every circle; coordinators see theirs. */
opsRoutes.get(
  '/ops/incidents',
  handler(async (req, res) => {
    const desk = await circlesRepo.isDesk(req.actor!.id);
    ok(res, { is_desk: desk, incidents: await emergencyRepo.live(req.actor!.id, desk) });
  }),
);

/* ------------------------------------------------------------ the feed */

opsRoutes.post(
  '/circles/:circleId/updates',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const body = parse(CreateUpdateBody, req.body);
    const created = await feedSvc.create({
      circleId: req.circle!.id,
      authorId: req.actor!.id,
      kind: body.kind,
      title: body.title,
      body: body.body,
      occurredAt: body.occurred_at,
      mediaIds: body.media_ids,
      correctsUpdateId: body.corrects_update_id,
    });
    ok(res, { update: created }, 201);
  }),
);

/* ---------------------------------------------------------------- health */

opsRoutes.post(
  '/circles/:circleId/vitals',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const body = parse(CreateVitalsBody, req.body);
    const row = await careRepo.createVitals({
      circleId: req.circle!.id,
      measuredAt: body.measured_at,
      systolic: body.systolic,
      diastolic: body.diastolic,
      pulse: body.pulse,
      weightKg: body.weight_kg,
      fastingSugar: body.fasting_sugar,
      note: body.note,
      createdBy: req.actor!.id,
    });
    ok(res, { vitals: { id: row!.id } }, 201);
  }),
);

opsRoutes.post(
  '/medications/:id/logs',
  handler(async (req, res) => {
    const med = await careRepo.medicationCircle(req.params.id!);
    if (!med) throw notFound('That medication');
    await assertMember(req.actor!.id, med.circle_id, ['coordinator', 'desk']);
    const body = parse(LogDoseBody, req.body);
    const row = await careRepo.logDose(
      req.params.id!,
      body.due_at,
      body.taken ? (body.taken_at ?? new Date()) : null,
      'coordinator',
    );
    ok(res, { log: { id: row!.id, taken: body.taken } });
  }),
);

opsRoutes.post(
  '/circles/:circleId/appointments',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const body = parse(CreateAppointmentBody, req.body);
    const row = await careRepo.createAppointment({
      circleId: req.circle!.id, kind: body.kind, title: body.title, clinician: body.clinician,
      facility: body.facility, scheduledFor: body.scheduled_for, transport: body.transport,
      escortUser: req.actor!.id, createdBy: req.actor!.id,
    });
    await audit.record({
      actorId: req.actor!.id, circleId: req.circle!.id, action: 'appointment.create',
      entity: 'appointment', entityId: row!.id,
    });
    ok(res, { appointment: { id: row!.id } }, 201);
  }),
);

opsRoutes.post(
  '/appointments/:id/complete',
  handler(async (req, res) => {
    // Membership is settled before anything is written.
    const appointment = await careRepo.appointmentById(req.params.id!);
    if (!appointment) throw notFound('That appointment');
    await assertMember(req.actor!.id, appointment.circle_id, ['coordinator', 'desk']);
    if (appointment.status !== 'scheduled') throw conflict('That appointment is already closed.');
    const body = CompleteAppointmentBody.safeParse(req.body);
    if (!body.success) throw badRequest('A visit summary is what the family actually reads. Write a line.');
    const { summary, document_id } = body.data;
    const done = await careRepo.completeAppointment(appointment.id, summary, document_id ?? null);
    if (!done) throw conflict('That appointment is already closed.');
    await feedSvc.create({
      circleId: done.circle_id,
      authorId: req.actor!.id,
      kind: 'doctor',
      title: done.title,
      body: summary,
      entity: { type: 'appointment', id: done.id },
    });
    ok(res, { appointment: { id: done.id, status: 'done' } });
  }),
);

/* ----------------------------------------------------------------- tasks */

opsRoutes.get(
  '/circles/:circleId/tasks',
  requireCircle(...STAFF),
  handler(async (req, res) => ok(res, { items: await careRepo.worklist(req.circle!.id) })),
);

opsRoutes.post(
  '/circles/:circleId/tasks',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const body = parse(CreateTaskBody, req.body);
    const row = await careRepo.createTask({
      circleId: req.circle!.id, area: body.area, kind: body.kind, title: body.title,
      detail: body.detail, dueOn: body.due_on, createdBy: req.actor!.id,
    });
    await audit.record({
      actorId: req.actor!.id, circleId: req.circle!.id, action: 'task.create',
      entity: 'task', entityId: row!.id,
    });
    ok(res, { task: { id: row!.id } }, 201);
  }),
);

opsRoutes.patch(
  '/tasks/:id',
  handler(async (req, res) => {
    const task = await careRepo.taskById(req.params.id!);
    if (!task) throw notFound('That task');
    await assertMember(req.actor!.id, task.circle_id, ['coordinator', 'desk']);
    const body = parse(UpdateTaskBody, req.body);

    // The family approves on the strength of this note, so it has to stay on the task, not only in a push.
    const question = body.status === 'needs_family' ? body.note : undefined;
    const updated = await careRepo.updateTask(task.id, {
      status: body.status,
      dueOn: body.due_on,
      detail: body.detail ?? (question ? [task.detail, question].filter(Boolean).join('\n') : undefined),
      receiptId: body.receipt_media_id,
    });
    await audit.record({
      actorId: req.actor!.id, circleId: task.circle_id, action: 'task.update',
      entity: 'task', entityId: task.id, diff: { from: task.status, to: body.status ?? task.status },
    });

    if (body.status === 'done') {
      await feedSvc.create({
        circleId: task.circle_id,
        authorId: req.actor!.id,
        kind: task.area === 'finance' ? 'money' : task.area === 'safety' ? 'safety' : 'task',
        title: task.title,
        body: body.note ?? (body.receipt_media_id ? 'Done, with the receipt filed.' : 'Done.'),
        entity: { type: 'task', id: task.id },
      });
    }
    if (body.status === 'needs_family') {
      await notifyFamily({
        circleId: task.circle_id,
        category: 'approvals',
        title: 'We need your go-ahead',
        body: `${task.title} — ${body.note ?? 'tap to approve'}`,
      });
    }
    ok(res, { task: updated });
  }),
);

/* -------------------------------------------------------------- requests */

opsRoutes.patch(
  '/requests/:id',
  handler(async (req, res) => {
    const row = await requestsRepo.byId(req.params.id!);
    if (!row) throw notFound('That request');
    await assertMember(req.actor!.id, row.circle_id, ['coordinator', 'desk']);
    const body = parse(UpdateRequestBody, req.body);
    ok(res, {
      request: await requestsSvc.updateStatus({
        requestId: row.id,
        actorId: req.actor!.id,
        status: body.status,
        note: body.note,
        assignedTo: body.assigned_to,
      }),
    });
  }),
);

/* ------------------------------------------------------------- emergency */

opsRoutes.post(
  '/incidents/:id/events',
  handler(async (req, res) => {
    const incident = await emergencyRepo.byId(req.params.id!);
    if (!incident) throw notFound('That incident');

    // Coordinators act on their own circles. The desk may act on any circle, but
    // only while an incident there is live — not as a general back door.
    const role = await assertMember(req.actor!.id, incident.circle_id).catch(() => null);
    const isLive = ['open', 'on_site', 'hospital'].includes(incident.status);
    const ours = role === 'coordinator' || role === 'desk';
    if (!ours && !(isLive && (await circlesRepo.isDesk(req.actor!.id)))) throw roleForbidden('That incident is not yours to act on.');

    const body = parse(IncidentEventBody, req.body);
    ok(res, await emergencySvc.addEvent({
      incidentId: incident.id,
      actorId: req.actor!.id,
      actorRole: role === 'coordinator' ? 'coordinator' : 'desk',
      event: body.event,
      detail: body.detail,
    }));
  }),
);

/* --------------------------------------------------------------- reports */

opsRoutes.post(
  '/circles/:circleId/reports',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const month = typeof req.body?.month === 'string' ? `${req.body.month.slice(0, 7)}-01` : monthKey(new Date());
    ok(res, await reportsSvc.draft(req.circle!.id, month), 201);
  }),
);

opsRoutes.post(
  '/circles/:circleId/reports/:month/publish',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const body = parse(PublishReportBody, req.body);
    const month = `${req.params.month!.slice(0, 7)}-01`;
    ok(res, await reportsSvc.publish({
      circleId: req.circle!.id,
      month,
      byUserId: req.actor!.id,
      narrative: body.narrative,
      recommendations: body.recommendations,
    }));
  }),
);

/* -------------------------------------------------------- circle admin */

opsRoutes.post(
  '/circles/:circleId/coordinator',
  requireCircle(...STAFF),
  handler(async (req, res) => {
    const userId = String(req.body?.user_id ?? '');
    if (!userId) throw badRequest('user_id is required.');
    const target = await usersRepo.findById(userId);
    if (!target?.is_staff || target.disabled_at) throw badRequest('Only active Sambhal staff can be a coordinator.');
    await tx((c) => circlesRepo.assignCoordinator(req.circle!.id, userId, c));
    await audit.record({
      actorId: req.actor!.id, circleId: req.circle!.id, action: 'coordinator.assign',
      entity: 'user', entityId: userId,
    });
    ok(res, { assigned: true });
  }),
);
