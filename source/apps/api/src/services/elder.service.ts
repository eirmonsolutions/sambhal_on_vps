import { DateTime } from 'luxon';
import * as circles from '../repos/circles.repo.js';
import * as care from '../repos/care.repo.js';
import * as feed from '../repos/feed.repo.js';
import * as reportsRepo from '../repos/reports.repo.js';
import { endOfDayIn, startOfDayIn } from '../lib/time.js';
import { todaysMedicines } from './care.service.js';
import { notFound } from '../lib/errors.js';

/**
 * The elder screens are deliberately thin. Four things on the home screen, a day
 * in large type, and no path to anything financial — the shape of the payload is
 * part of that promise, not only the UI.
 */
export async function home(circleId: string) {
  const circle = await circles.get(circleId);
  if (!circle) throw notFound('That circle');
  const zone = circle.timezone;
  const now = DateTime.now().setZone(zone);

  const [coordinator, nextVisit, booking, recentFamily] = await Promise.all([
    circles.coordinator(circleId),
    care.upcomingAppointments(circleId, 1),
    reportsRepo.nextBooking(circleId),
    feed.listUpdates({ circleId, kinds: ['video_call', 'photo'], limit: 1 }),
  ]);

  return {
    greeting: { pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', en: 'Hello' },
    elder_name: circle.elder_name,
    local_time: now.toISO(),
    coordinator: coordinator
      ? { name: coordinator.full_name, phone: coordinator.phone_e164 }
      : null,
    next_visit: nextVisit[0]
      ? { at: (nextVisit[0] as any).scheduled_for, title: (nextVisit[0] as any).title }
      : null,
    next_family_call: booking ? { at: booking.slot_start, room_url: booking.room_url } : null,
    family_note: recentFamily[0] ? recentFamily[0].title : null,
    helpline: '+916239007595',
  };
}

export async function day(circleId: string) {
  const circle = await circles.get(circleId);
  if (!circle) throw notFound('That circle');
  const zone = circle.timezone;
  const from = startOfDayIn(zone);
  const to = endOfDayIn(zone);

  const [medicines, appointments, visit] = await Promise.all([
    todaysMedicines(circleId, zone),
    care.upcomingAppointments(circleId, 3),
    feed.listUpdates({ circleId, kinds: ['visit'], limit: 1 }),
  ]);

  const items: { at: Date | null; label_en: string; label_pa: string | null; done: boolean }[] = [];

  for (const m of medicines) {
    for (const d of m.doses) {
      items.push({ at: d.due_at, label_en: `${m.name} — ${m.dose}`, label_pa: 'ਦਵਾਈ', done: d.taken });
    }
  }
  for (const a of appointments as any[]) {
    if (a.scheduled_for >= from && a.scheduled_for <= to) {
      items.push({ at: a.scheduled_for, label_en: a.title, label_pa: 'ਡਾਕਟਰ', done: false });
    }
  }
  if (visit[0] && visit[0].occurred_at >= from) {
    items.push({ at: visit[0].occurred_at, label_en: visit[0].title, label_pa: 'ਫੇਰੀ', done: true });
  }

  items.sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
  return { date: DateTime.now().setZone(zone).toISODate(), timezone: zone, items };
}
