import type { RequestCategory, RequestStatus, Urgency } from '@sambhal/types';
import { tx } from '../db/pool.js';
import * as requests from '../repos/requests.repo.js';
import * as circles from '../repos/circles.repo.js';
import * as audit from '../repos/audit.repo.js';
import { notFound } from '../lib/errors.js';
import { notifyFamily } from './notify.service.js';

const TRACKER: RequestStatus[] = ['received', 'assigned', 'in_progress', 'done'];

const present = (r: requests.RequestRow & { raised_by_name?: string; assigned_name?: string | null; latest_note?: string | null }) => ({
  id: r.id,
  category: r.category,
  body: r.body,
  urgency: r.urgency,
  wanted_by: r.wanted_by,
  status: r.status,
  raised_by: r.raised_by_name ?? null,
  assigned_to: r.assigned_name ?? null,
  latest_note: r.latest_note ?? null,
  created_at: r.created_at,
  updated_at: r.updated_at,
  tracker: TRACKER.map((s, i) => ({
    step: s,
    reached: r.status === 'cancelled' ? false : TRACKER.indexOf(r.status === 'needs_family' ? 'assigned' : r.status) >= i,
  })),
});

export async function list(circleId: string, includeDone: boolean) {
  const rows = await requests.listFor(circleId, includeDone);
  return { items: rows.map(present) };
}

export async function detail(circleId: string, requestId: string) {
  const row = await requests.byId(requestId);
  if (!row || row.circle_id !== circleId) throw notFound('That request');
  return { ...present(row), events: await requests.events(requestId) };
}

/** The family app's only write path into operations. */
export async function create(input: {
  circleId: string;
  raisedBy: string;
  category: RequestCategory;
  body: string;
  urgency: Urgency;
  wantedBy?: Date;
  mediaIds?: string[];
}) {
  const row = await tx(async (client) => {
    const created = await requests.create(input, client);
    if (!created) throw new Error('request insert returned nothing');
    await requests.addEvent({ requestId: created.id, status: 'received', actorId: input.raisedBy }, client);
    if (input.mediaIds?.length) await requests.attachMedia(created.id, input.mediaIds, client);
    await audit.record(
      { actorId: input.raisedBy, circleId: input.circleId, action: 'request.create', entity: 'request', entityId: created.id, diff: { category: input.category, urgency: input.urgency } },
      client,
    );
    return created;
  });

  const coordinator = await circles.coordinator(input.circleId);
  // The coordinator app polls its own queue; the family sees it immediately.
  return { ...present(row), assigned_to: coordinator?.full_name ?? null };
}

/** Coordinator write: move it along, with a note the family can read. */
export async function updateStatus(input: {
  requestId: string;
  actorId: string;
  status: RequestStatus;
  note?: string;
  assignedTo?: string | null;
}) {
  const existing = await requests.byId(input.requestId);
  if (!existing) throw notFound('That request');

  const row = await tx(async (client) => {
    const updated = await requests.setStatus(
      input.requestId,
      { status: input.status, ...(input.assignedTo !== undefined ? { assignedTo: input.assignedTo } : {}) },
      client,
    );
    await requests.addEvent({ requestId: input.requestId, status: input.status, note: input.note, actorId: input.actorId }, client);
    await audit.record(
      { actorId: input.actorId, circleId: existing.circle_id, action: 'request.status', entity: 'request', entityId: input.requestId, diff: { from: existing.status, to: input.status } },
      client,
    );
    return updated!;
  });

  if (input.status === 'needs_family' || input.status === 'done') {
    await notifyFamily({
      circleId: existing.circle_id,
      category: 'approvals',
      title: input.status === 'done' ? 'That is done' : 'We need your go-ahead',
      body: input.note ?? existing.body.slice(0, 120),
      link: `sambhal://request/${input.requestId}`,
    });
  }

  return present(row);
}
