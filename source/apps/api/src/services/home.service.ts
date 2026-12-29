import { DateTime } from 'luxon';
import * as circlesRepo from '../repos/circles.repo.js';
import * as feed from '../repos/feed.repo.js';
import * as care from '../repos/care.repo.js';
import * as emergency from '../repos/emergency.repo.js';
import * as reports from '../repos/reports.repo.js';
import * as requests from '../repos/requests.repo.js';
import { ageFrom, endOfDayIn, startOfDayIn } from '../lib/time.js';
import { notFound } from '../lib/errors.js';
import { presentUpdate } from './feed.service.js';

/**
 * One composed payload for Family/Home. The home screen is the screen people open
 * at 2am; it gets one round trip, and the emergency band renders from it even if
 * everything below is still loading.
 */
export async function homePayload(circleId: string, viewerId: string, viewerTz: string) {
  const circle = await circlesRepo.get(circleId);
  if (!circle) throw notFound('That circle');

  const zone = circle.timezone;
  const dayStart = startOfDayIn(zone);
  const dayEnd = endOfDayIn(zone);

  const [
    coordinator, incident, updates, doses, nextAppointment, latestReport,
    openRequests, members, unread,
  ] = await Promise.all([
    circlesRepo.coordinator(circleId),
    emergency.openFor(circleId),
    feed.listUpdates({ circleId, limit: 3 }),
    care.adherence(circleId, dayStart, dayEnd),
    care.upcomingAppointments(circleId, 1),
    reports.latestPublished(circleId),
    requests.openCount(circleId),
    circlesRepo.members(circleId),
    feed.unreadCount(circleId, viewerId),
  ]);

  const viewer = members.find((m) => m.user_id === viewerId);
  const lastContact = (await feed.listUpdates({ circleId, kinds: ['call', 'visit', 'video_call'], limit: 1 }))[0];
  const todaysVisit = (await feed.listUpdates({ circleId, kinds: ['visit'], limit: 1 }))[0];
  const checkIn = (await feed.listUpdates({ circleId, kinds: ['call'], limit: 1 }))[0];

  return {
    circle: {
      id: circle.id,
      elder_name: circle.elder_name,
      age: ageFrom(circle.elder_dob),
      city: circle.city,
      timezone: zone,
      local_time: DateTime.now().setZone(zone).toISO(),
      status: incident ? 'incident' : 'well',
      onboarding_step: circle.onboarding_step,
    },
    viewer: {
      role: viewer?.role ?? 'member',
      relationship: viewer?.relationship ?? null,
      timezone: viewerTz,
      local_time: DateTime.now().setZone(viewerTz).toISO(),
    },
    last_contact: lastContact
      ? { kind: lastContact.kind, at: lastContact.occurred_at, title: lastContact.title }
      : null,
    today: {
      check_in: checkIn && checkIn.occurred_at >= dayStart
        ? { status: 'done', at: checkIn.occurred_at }
        : { status: 'pending', at: null },
      next_visit: todaysVisit && todaysVisit.occurred_at >= dayStart
        ? { at: todaysVisit.occurred_at, title: todaysVisit.title }
        : null,
      next_appointment: nextAppointment[0]
        ? { at: nextAppointment[0].scheduled_for, title: nextAppointment[0].title, escort: nextAppointment[0].escort_name }
        : null,
      medicines: { due: doses?.due ?? 0, taken: doses?.taken ?? 0 },
    },
    coordinator: coordinator
      ? { id: coordinator.user_id, name: coordinator.full_name, phone: coordinator.phone_e164, since: coordinator.started_at }
      : null,
    incident: incident ? { id: incident.id, status: incident.status, opened_at: incident.opened_at } : null,
    updates: updates.map(presentUpdate),
    open_requests: openRequests?.count ?? 0,
    unread_messages: unread?.count ?? 0,
    report: latestReport
      ? { month: latestReport.month, published_at: latestReport.published_at, stats: latestReport.stats }
      : null,
  };
}
