import { Router } from 'express';
import { DateTime } from 'luxon';
import {
  BookCallBody, CreateMessageBody, CreateRequestBody, InviteBody, OpenIncidentBody, UpdateKind,
} from '@sambhal/types';
import { decodeCursor, encodeCursor, handler, ok, pageLimit, parse } from '../lib/http.js';
import { assertMember, requireAuth, requireCircle } from '../middleware/auth.js';
import { idempotent } from '../middleware/idempotency.js';
import { badRequest, notFound } from '../lib/errors.js';
import { monthKey } from '../lib/time.js';
import * as home from '../services/home.service.js';
import * as feedSvc from '../services/feed.service.js';
import * as careSvc from '../services/care.service.js';
import * as emergencySvc from '../services/emergency.service.js';
import * as requestsSvc from '../services/requests.service.js';
import * as reportsSvc from '../services/reports.service.js';
import * as elderSvc from '../services/elder.service.js';
import * as feed from '../repos/feed.repo.js';
import * as reportsRepo from '../repos/reports.repo.js';
import * as circlesRepo from '../repos/circles.repo.js';
import * as careRepo from '../repos/care.repo.js';
import * as emergencyRepo from '../repos/emergency.repo.js';
import * as requestsRepo from '../repos/requests.repo.js';
import * as users from '../repos/users.repo.js';
import * as audit from '../repos/audit.repo.js';
import { notifyFamily } from '../services/notify.service.js';

export const familyRoutes = Router();
familyRoutes.use(requireAuth);

const isLive = (status: string) => ['open', 'on_site', 'hospital'].includes(status);

const FAMILY = ['owner', 'member'] as const;
const FAMILY_AND_STAFF = ['owner', 'member', 'coordinator', 'desk'] as const;

/* ----------------------------------------------------------- the screens */

familyRoutes.get(
  '/circles/:circleId/home',
  requireCircle(...FAMILY),
  handler(async (req, res) => {
    const me = await users.findById(req.actor!.id);
    ok(res, await home.homePayload(req.circle!.id, req.actor!.id, me?.timezone ?? 'Asia/Kolkata'));
  }),
);

familyRoutes.get(
  '/circles/:circleId/updates',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => {
    const kindsRaw = String(req.query.kind ?? '').split(',').filter(Boolean);
    const kinds = kindsRaw.filter((k) => UpdateKind.safeParse(k).success) as never[];
    const page = await feedSvc.list({
      circleId: req.circle!.id,
      kinds: kinds.length ? kinds : undefined,
      cursor: decodeCursor(req.query.cursor),
      limit: pageLimit(req.query.limit),
    });
    ok(res, { items: page.items, next_cursor: page.next_cursor ? encodeCursor(page.next_cursor) : null });
  }),
);

familyRoutes.get(
  '/updates/:id',
  handler(async (req, res) => {
    const row = await feed.getUpdate(req.params.id!);
    if (!row) throw notFound('That update');
    await assertMember(req.actor!.id, row.circle_id, [...FAMILY_AND_STAFF]);
    ok(res, await feedSvc.getOne(row.circle_id, row.id));
  }),
);

familyRoutes.get(
  '/circles/:circleId/care-summary',
  requireCircle(...FAMILY),
  handler(async (req, res) => ok(res, await careSvc.summary(req.circle!.id))),
);

familyRoutes.get(
  '/circles/:circleId/services',
  requireCircle(...FAMILY),
  handler(async (req, res) => ok(res, await careSvc.services(req.circle!.id))),
);

familyRoutes.get(
  '/circles/:circleId/health',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => ok(res, await careSvc.health(req.circle!.id, req.circle!.timezone))),
);

// Money is family-only: the elder role never reaches it, and neither does staff.
familyRoutes.get(
  '/circles/:circleId/finance',
  requireCircle(...FAMILY),
  handler(async (req, res) => ok(res, await careSvc.finance(req.circle!.id))),
);

familyRoutes.get(
  '/circles/:circleId/safety',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => ok(res, await careSvc.safety(req.circle!.id))),
);

familyRoutes.get(
  '/circles/:circleId/emergency',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => ok(res, await emergencySvc.overview(req.circle!.id))),
);

familyRoutes.get(
  '/incidents/:id',
  handler(async (req, res) => {
    const row = await emergencyRepo.byId(req.params.id!);
    if (!row) throw notFound('That incident');
    // The desk follows any live incident; everyone else only their own circle's.
    const deskOnLive = isLive(row.status) && (await circlesRepo.isDesk(req.actor!.id));
    if (!deskOnLive) await assertMember(req.actor!.id, row.circle_id);
    ok(res, await emergencySvc.detail(row.id, row.circle_id));
  }),
);

familyRoutes.get(
  '/circles/:circleId/subscription',
  requireCircle(...FAMILY),
  handler(async (req, res) => {
    const [current, plans, invoices] = await Promise.all([
      reportsRepo.subscription(req.circle!.id),
      reportsRepo.allPlans(),
      reportsRepo.invoices(req.circle!.id),
    ]);
    ok(res, {
      current,
      plans,
      invoices,
      promises: [
        'One dedicated coordinator',
        'Background-checked staff',
        '24/7 emergency helpline',
        'A written report every month',
        'No lock-in contract',
      ],
    });
  }),
);

familyRoutes.get(
  '/circles/:circleId/reports/:month',
  requireCircle(...FAMILY),
  handler(async (req, res) => {
    const month = req.params.month === 'latest'
      ? monthKey(new Date())
      : (req.params.month ?? '').match(/^\d{4}-\d{2}(-01)?$/)
        ? `${req.params.month!.slice(0, 7)}-01`
        : null;
    if (!month) throw badRequest('Month should look like 2026-08.');
    ok(res, await reportsSvc.read(req.circle!.id, month));
  }),
);

familyRoutes.get(
  '/circles/:circleId/reports',
  requireCircle(...FAMILY),
  handler(async (req, res) => ok(res, { months: await reportsSvc.months(req.circle!.id) })),
);

familyRoutes.get(
  '/circles/:circleId/thread',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => {
    const rows = await feed.listMessages({
      circleId: req.circle!.id,
      cursor: decodeCursor(req.query.cursor),
      limit: pageLimit(req.query.limit, 30),
    });
    await feed.markThreadRead(req.circle!.id, req.actor!.id);
    const coordinator = await circlesRepo.coordinator(req.circle!.id);
    const last = rows[rows.length - 1];
    ok(res, {
      coordinator: coordinator && {
        id: coordinator.user_id, name: coordinator.full_name, phone: coordinator.phone_e164, since: coordinator.started_at,
      },
      items: rows.map((m) => ({
        id: m.id, body: m.body, media_id: m.media_id, sent_at: m.sent_at,
        sender: { id: m.sender_id, name: m.sender_name, is_me: m.sender_id === req.actor!.id },
      })),
      next_cursor: last && rows.length === pageLimit(req.query.limit, 30)
        ? encodeCursor({ at: last.sent_at.toISOString(), id: last.id })
        : null,
    });
  }),
);

familyRoutes.get(
  '/circles/:circleId/requests',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) =>
    ok(res, await requestsSvc.list(req.circle!.id, req.query.include === 'all')),
  ),
);

familyRoutes.get(
  '/requests/:id',
  handler(async (req, res) => {
    const row = await requestsRepo.byId(req.params.id!);
    if (!row) throw notFound('That request');
    await assertMember(req.actor!.id, row.circle_id, [...FAMILY_AND_STAFF]);
    ok(res, await requestsSvc.detail(row.circle_id, row.id));
  }),
);

familyRoutes.get(
  '/documents/:id',
  handler(async (req, res) => {
    const media = await feed.getMedia(req.params.id!);
    if (!media) throw notFound('That document');
    await assertMember(req.actor!.id, media.circle_id, [...FAMILY_AND_STAFF]);
    await audit.record({
      actorId: req.actor!.id, circleId: media.circle_id, action: 'document.read',
      entity: 'media', entityId: media.id,
    });
    const doc = await careSvc.document(media.circle_id, media.id);
    if (!doc) throw notFound('That document');
    ok(res, { document: doc });
  }),
);

/* ------------------------------------------------------- the elder screens */

familyRoutes.get(
  '/circles/:circleId/elder-home',
  requireCircle('elder', 'owner', 'member'),
  handler(async (req, res) => ok(res, await elderSvc.home(req.circle!.id))),
);

familyRoutes.get(
  '/circles/:circleId/elder-day',
  requireCircle('elder', 'owner', 'member'),
  handler(async (req, res) => ok(res, await elderSvc.day(req.circle!.id))),
);

/* ------------------------------------------------------------- the writes */

familyRoutes.post(
  '/circles/:circleId/requests',
  requireCircle(...FAMILY),
  idempotent,
  handler(async (req, res) => {
    const body = parse(CreateRequestBody, req.body);
    const created = await requestsSvc.create({
      circleId: req.circle!.id,
      raisedBy: req.actor!.id,
      category: body.category,
      body: body.body,
      urgency: body.urgency,
      wantedBy: body.wanted_by,
      mediaIds: body.media_ids,
    });
    ok(res, { request: created }, 201);
  }),
);

familyRoutes.post(
  '/circles/:circleId/messages',
  requireCircle('owner', 'member', 'coordinator'),
  idempotent,
  handler(async (req, res) => {
    const body = parse(CreateMessageBody, req.body);
    const msg = await feed.createMessage({
      circleId: req.circle!.id,
      senderId: req.actor!.id,
      body: body.body,
      mediaId: body.media_id,
    });
    ok(res, { message: { id: msg!.id, sent_at: msg!.sent_at } }, 201);
  }),
);

familyRoutes.post(
  '/circles/:circleId/incidents',
  requireCircle('owner', 'member', 'elder'),
  handler(async (req, res) => {
    const body = parse(OpenIncidentBody, req.body);
    const out = await emergencySvc.open({
      circleId: req.circle!.id,
      openedBy: req.actor!.id,
      source: body.source,
      note: body.note,
    });
    ok(res, {
      incident: { id: out.incident.id, status: out.incident.status, opened_at: out.incident.opened_at },
      joined_existing: out.joined_existing,
      helpline: '+916239007595',
    }, out.joined_existing ? 200 : 201);
  }),
);

familyRoutes.post(
  '/tasks/:id/approve',
  handler(async (req, res) => {
    const task = await careRepo.taskById(req.params.id!);
    if (!task) throw notFound('That task');
    await assertMember(req.actor!.id, task.circle_id, ['owner', 'member']);
    if (task.status !== 'needs_family') throw badRequest('That task is not waiting on you.');
    const updated = await careRepo.updateTask(task.id, { status: 'in_progress' });
    await audit.record({
      actorId: req.actor!.id, circleId: task.circle_id, action: 'task.approve',
      entity: 'task', entityId: task.id,
    });
    ok(res, { task: updated });
  }),
);

/** Slots are offered in the family member's own zone, which is the whole point. */
familyRoutes.get(
  '/circles/:circleId/call-slots',
  requireCircle(...FAMILY),
  handler(async (req, res) => {
    const me = await users.findById(req.actor!.id);
    const viewerZone = me?.timezone ?? 'Asia/Kolkata';
    const circleZone = req.circle!.timezone;
    const slots: { start: string; viewer_local: string; circle_local: string }[] = [];

    for (let day = 1; day <= 7 && slots.length < 12; day += 1) {
      for (const hour of [9, 17, 20]) {
        const start = DateTime.now().setZone(viewerZone).plus({ days: day }).set({ hour, minute: 0, second: 0, millisecond: 0 });
        const atTheirEnd = start.setZone(circleZone);
        // Never offer a slot that rings at their parent's bedside at 3am.
        if (atTheirEnd.hour < 8 || atTheirEnd.hour > 21) continue;
        slots.push({
          start: start.toISO()!,
          viewer_local: start.toFormat('ccc d LLL, h:mm a'),
          circle_local: atTheirEnd.toFormat('ccc d LLL, h:mm a'),
        });
      }
    }
    ok(res, { timezone: viewerZone, circle_timezone: circleZone, slots });
  }),
);

familyRoutes.post(
  '/circles/:circleId/call-bookings',
  requireCircle(...FAMILY),
  idempotent,
  handler(async (req, res) => {
    const body = parse(BookCallBody, req.body);
    const start = body.slot_start;
    const end = new Date(start.getTime() + 30 * 60_000);
    const booking = await reportsRepo.book({
      circleId: req.circle!.id, bookedBy: req.actor!.id, start, end,
    });
    await notifyFamily({
      circleId: req.circle!.id,
      category: 'visits',
      title: 'Video call booked',
      body: DateTime.fromJSDate(start).setZone(req.circle!.timezone).toFormat("ccc d LLL 'at' h:mm a"),
      exceptUserId: req.actor!.id,
    });
    ok(res, { booking }, 201);
  }),
);

/** Owner only: siblings are invited, never self-registered. */
familyRoutes.post(
  '/circles/:circleId/invites',
  requireCircle('owner'),
  handler(async (req, res) => {
    const body = parse(InviteBody, req.body);
    const invite = await circlesRepo.createInvite({
      circleId: req.circle!.id,
      phone: body.phone_e164,
      fullName: body.full_name,
      relationship: body.relationship,
      role: body.role,
      invitedBy: req.actor!.id,
    });
    await audit.record({
      actorId: req.actor!.id, circleId: req.circle!.id, action: 'invite.create',
      entity: 'invite', entityId: invite!.id, diff: { role: body.role },
    });
    ok(res, { invite: { id: invite!.id, role: body.role, full_name: body.full_name } }, 201);
  }),
);

familyRoutes.get(
  '/circles/:circleId/members',
  requireCircle(...FAMILY_AND_STAFF),
  handler(async (req, res) => {
    const rows = await circlesRepo.members(req.circle!.id);
    ok(res, {
      members: rows.map((m) => ({
        id: m.user_id, name: m.full_name, role: m.role, relationship: m.relationship,
        phone: req.circle!.role === 'owner' ? m.phone_e164 : undefined,
      })),
    });
  }),
);

familyRoutes.delete(
  '/circles/:circleId/members/:userId',
  requireCircle('owner'),
  handler(async (req, res) => {
    const target = req.params.userId!;
    if (target === req.actor!.id) throw badRequest('You cannot remove yourself from your own circle.');
    await circlesRepo.revokeMember(req.circle!.id, target);
    // Access ends now, not whenever their token happens to expire.
    await users.revokeAllForUser(target);
    await users.deleteAllPushTokens(target);
    await audit.record({
      actorId: req.actor!.id, circleId: req.circle!.id, action: 'member.revoke',
      entity: 'user', entityId: target,
    });
    ok(res, { removed: true });
  }),
);
