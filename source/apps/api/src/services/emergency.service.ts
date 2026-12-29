import { config } from '../config.js';
import { tx } from '../db/pool.js';
import * as emergency from '../repos/emergency.repo.js';
import * as care from '../repos/care.repo.js';
import * as circles from '../repos/circles.repo.js';
import * as audit from '../repos/audit.repo.js';
import { notFound } from '../lib/errors.js';
import { notifyFamily } from './notify.service.js';
import { logger } from '../logger.js';

/** The Care/Emergency screen: everything the family needs before anything happens. */
export async function overview(circleId: string) {
  const [open, tieupList, policyList, contactList, past] = await Promise.all([
    emergency.openFor(circleId),
    care.tieups(circleId),
    care.policies(circleId),
    care.contacts(circleId),
    emergency.history(circleId, 5),
  ]);
  return {
    open_incident: open ? { id: open.id, status: open.status, opened_at: open.opened_at } : null,
    helpline: '+916239007595',
    what_happens: [
      { step: 1, title: 'We reach them within minutes', detail: 'The on-call team calls and the nearest coordinator is dispatched.' },
      { step: 2, title: 'Ambulance & hospital', detail: 'A tie-up ambulance is sent and the hospital is told they are coming.' },
      { step: 3, title: 'Admission & paperwork', detail: 'Someone from Sambhal is physically there for forms, deposits and ID.' },
      { step: 4, title: 'Cashless insurance', detail: 'We coordinate with the TPA so you are not wiring money at 3am.' },
      { step: 5, title: 'You are kept informed', detail: 'Calls and written updates at every stage, in your time zone.' },
    ],
    tieups: tieupList,
    policies: policyList,
    contacts: contactList,
    history: past.map((i) => ({
      id: i.id, opened_at: i.opened_at, status: i.status, outcome: i.outcome, closed_at: i.closed_at,
    })),
  };
}

/**
 * Opening an incident is the one write that must never fail quietly. A second press
 * during a live incident joins the existing one rather than starting a rival.
 */
export async function open(input: { circleId: string; openedBy: string; source: string; note?: string }) {
  const existing = await emergency.openFor(input.circleId);
  if (existing) {
    await emergency.addEvent({
      incidentId: existing.id, actor: 'system', event: 'called',
      detail: `Another press from ${input.source}`,
    });
    return { incident: existing, joined_existing: true };
  }

  const incident = await tx(async (client) => {
    const row = await emergency.create(
      { circleId: input.circleId, openedBy: input.openedBy, source: input.source },
      client,
    );
    if (!row) throw new Error('incident insert returned nothing');
    await emergency.addEvent(
      { incidentId: row.id, actor: input.source === 'elder_app' ? 'elder' : 'family', actorId: input.openedBy, event: 'opened', detail: input.note },
      client,
    );
    await audit.record(
      { actorId: input.openedBy, circleId: input.circleId, action: 'incident.open', entity: 'incident', entityId: row.id, diff: { source: input.source } },
      client,
    );
    return row;
  });

  const circle = await circles.get(input.circleId);
  await notifyFamily({
    circleId: input.circleId,
    category: 'emergency',
    title: `Emergency — ${circle?.elder_name ?? 'your parent'}`,
    body: 'Sambhal is on the line now. Tap to follow it live.',
    link: `sambhal://incident/${incident.id}`,
  });
  await emergency.addEvent({ incidentId: incident.id, actor: 'system', event: 'family_notified' });

  logger.warn({ incidentId: incident.id, circleId: input.circleId, source: input.source }, 'incident opened');
  return { incident, joined_existing: false };
}

export async function detail(incidentId: string, circleId?: string) {
  const incident = await emergency.byId(incidentId);
  if (!incident || (circleId && incident.circle_id !== circleId)) throw notFound('That incident');
  const [timeline, tieupList, contactList, policyList] = await Promise.all([
    emergency.events(incidentId),
    care.tieups(incident.circle_id),
    care.contacts(incident.circle_id),
    care.policies(incident.circle_id),
  ]);
  return {
    incident: {
      id: incident.id, status: incident.status, source: incident.source, opened_at: incident.opened_at,
      acknowledged_at: incident.acknowledged_at, outcome: incident.outcome, closed_at: incident.closed_at,
    },
    timeline,
    tieups: tieupList,
    contacts: contactList,
    policies: policyList,
  };
}

/** Desk writes: acknowledged, dispatched, reached, admitted, resolved. */
export async function addEvent(input: {
  incidentId: string;
  actorId: string;
  actorRole: 'desk' | 'coordinator';
  event: string;
  detail?: string;
}) {
  const incident = await emergency.byId(input.incidentId);
  if (!incident) throw notFound('That incident');

  await emergency.addEvent({
    incidentId: input.incidentId, actor: input.actorRole, actorId: input.actorId,
    event: input.event, detail: input.detail,
  });

  if (input.event === 'acknowledged') await emergency.acknowledge(input.incidentId, input.actorId);
  if (input.event === 'reached') await emergency.setStatus(input.incidentId, 'on_site', null);
  if (input.event === 'admitted') await emergency.setStatus(input.incidentId, 'hospital', null);
  if (input.event === 'resolved') await emergency.setStatus(input.incidentId, 'resolved', input.detail ?? null);
  if (input.event === 'cancelled') await emergency.setStatus(input.incidentId, 'cancelled', input.detail ?? 'Pressed by mistake');

  const headline: Record<string, string> = {
    acknowledged: 'Sambhal has picked up',
    dispatched: 'An ambulance is on the way',
    reached: 'Our coordinator has reached them',
    admitted: 'They have been admitted',
    resolved: 'The emergency is over',
    cancelled: 'That alert was cancelled',
  };
  if (headline[input.event]) {
    await notifyFamily({
      circleId: incident.circle_id,
      category: 'emergency',
      title: headline[input.event]!,
      body: input.detail ?? 'Tap to see the full timeline.',
      link: `sambhal://incident/${incident.id}`,
    });
  }

  await audit.record({
    actorId: input.actorId, circleId: incident.circle_id, action: `incident.${input.event}`,
    entity: 'incident', entityId: incident.id,
  });

  return detail(input.incidentId);
}

export const escalationWindows = {
  ackSec: config.INCIDENT_ACK_ESCALATE_SEC,
  smsSec: config.INCIDENT_SMS_FALLBACK_SEC,
};
