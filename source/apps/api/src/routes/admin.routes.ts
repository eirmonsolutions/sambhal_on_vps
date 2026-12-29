/**
 * The office: every family and every member of staff. The only routes that are not
 * scoped to a circle, so each request re-checks the admin flag in the database.
 */
import { Router, type RequestHandler } from 'express';
import {
  AddFamilyMemberBody, SignInCodeBody, AssignCoordinatorBody, CreateFamilyBody, CreateStaffBody, UpdateFamilyBody, UpdateStaffBody,
} from '@sambhal/types';
import { notFound, roleForbidden } from '../lib/errors.js';
import { handler, ok, parse } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import * as repo from '../repos/admin.repo.js';
import * as audit from '../repos/audit.repo.js';
import { officeCode } from '../services/auth.service.js';
import * as admin from '../services/admin.service.js';

const requireAdmin: RequestHandler = (req, _res, next) => {
  repo.isAdmin(req.actor!.id).then((yes) => next(yes ? undefined : roleForbidden('This is for Sambhal admins only.'))).catch(next);
};

export const adminRoutes = Router();
adminRoutes.use(requireAuth, requireAdmin);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
for (const name of ['id', 'userId']) adminRoutes.param(name, (_req, _res, next, v) => next(UUID.test(v) ? undefined : notFound()));

adminRoutes.get('/overview', handler(async (_req, res) => {
  const [counts, families, incidents, requests] = await Promise.all([repo.overview(), repo.families(), repo.incidents(), repo.requests(true)]);
  const current = families.filter((f) => f.status !== 'ended');
  ok(res, {
    counts,
    incidents: incidents.filter((i) => ['open', 'on_site', 'hospital'].includes(i.status)),
    unassigned: current.filter((f) => !f.coordinator_id),
    overdue: current.filter((f) => f.overdue_tasks > 0),
    requests: requests.slice(0, 6),
  });
}));

adminRoutes.get('/plans', handler(async (_req, res) => ok(res, { items: await repo.plans() })));
adminRoutes.get('/requests', handler(async (req, res) => ok(res, { items: await repo.requests(req.query.show !== 'closed') })));
adminRoutes.get('/incidents', handler(async (_req, res) => ok(res, { items: await repo.incidents() })));
adminRoutes.get('/activity', handler(async (req, res) => {
  const before = Number(req.query.before);
  ok(res, { items: await repo.activity(Number.isSafeInteger(before) && before > 0 ? before : undefined) });
}));

/* -------------------------------------------------------------- families */

adminRoutes.get('/families', handler(async (_req, res) => ok(res, { items: await repo.families() })));

adminRoutes.post('/families', handler(async (req, res) => {
  ok(res, { id: await admin.createFamily(req.actor!.id, parse(CreateFamilyBody, req.body)) }, 201);
}));

adminRoutes.get('/families/:id', handler(async (req, res) => {
  const id = req.params.id!;
  const family = await repo.family(id);
  if (!family) throw notFound('That family');
  const [circle, people, invites, coordinators, tasks, requests, incidents, updates, appointments, vitals, medications, invoices, messages, reports] =
    await Promise.all([
      repo.circle(id), repo.people(id), repo.pendingInvites(id), repo.coordinatorHistory(id), repo.tasks(id), repo.familyRequests(id),
      repo.incidents(id), repo.updates(id), repo.appointments(id), repo.vitals(id), repo.medications(id), repo.invoices(id), repo.messages(id), repo.reports(id),
    ]);
  // Health, money and private messages: who looked is on record, once per sitting rather than per refresh.
  if (!(await repo.viewedRecently(req.actor!.id, id))) await audit.record({ actorId: req.actor!.id, circleId: id, action: 'admin.family.view', entity: 'circle', entityId: id });
  ok(res, {
    family: { ...family, ...circle }, people, invites, coordinators, tasks, requests, incidents, updates, appointments, vitals, medications, invoices, messages, reports,
  });
}));

adminRoutes.patch('/families/:id', handler(async (req, res) => {
  await admin.updateFamily(req.actor!.id, req.params.id!, parse(UpdateFamilyBody, req.body));
  ok(res, { saved: true });
}));

adminRoutes.put('/families/:id/coordinator', handler(async (req, res) => {
  await admin.setCoordinator(req.actor!.id, req.params.id!, parse(AssignCoordinatorBody, req.body).user_id);
  ok(res, { saved: true });
}));

adminRoutes.post('/families/:id/members', handler(async (req, res) => {
  await admin.addMember(req.actor!.id, req.params.id!, parse(AddFamilyMemberBody, req.body));
  ok(res, { saved: true }, 201);
}));

adminRoutes.delete('/families/:id/members/:userId', handler(async (req, res) => {
  await admin.removeMember(req.actor!.id, req.params.id!, req.params.userId!);
  ok(res, { removed: true });
}));

/** A sign-in code to read out over the phone, while texts are not connected. */
adminRoutes.post('/sign-in-codes', handler(async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  ok(res, await officeCode(parse(SignInCodeBody, req.body).phone_e164, req.actor!.id), 201);
}));

/* ----------------------------------------------------------------- staff */

adminRoutes.get('/staff', handler(async (_req, res) => ok(res, { items: await repo.staff() })));

adminRoutes.post('/staff', handler(async (req, res) => {
  ok(res, { id: await admin.createStaff(req.actor!.id, parse(CreateStaffBody, req.body)) }, 201);
}));

adminRoutes.patch('/staff/:userId', handler(async (req, res) => {
  await admin.updateStaff(req.actor!.id, req.params.userId!, parse(UpdateStaffBody, req.body));
  ok(res, { saved: true });
}));
