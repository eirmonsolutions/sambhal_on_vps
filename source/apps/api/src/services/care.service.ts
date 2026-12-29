import { DateTime } from 'luxon';
import * as care from '../repos/care.repo.js';
import * as feed from '../repos/feed.repo.js';
import * as reports from '../repos/reports.repo.js';
import { endOfDayIn, startOfDayIn } from '../lib/time.js';
import { storage } from '../providers/storage.js';

const AREA_LABELS: Record<string, { title: string; items: string[] }> = {
  finance: {
    title: 'Financial & admin',
    items: ['Bills, banking & FD renewals', 'Pension life certificate', 'Insurance & scam protection'],
  },
  mobility: {
    title: 'Mobility & escort',
    items: ['Accompanied doctor visits', 'Errands & outings', 'Airport pickups when you visit'],
  },
  emergency: {
    title: 'Emergency & hospital',
    items: ['24/7 line & ambulance tie-ups', 'Admission & paperwork', 'Cashless insurance coordination'],
  },
  companionship: {
    title: 'Companionship',
    items: ['Regular companion visits', 'Daily check-in calls', 'Festivals & video calls with family'],
  },
  safety: {
    title: 'Home safety',
    items: ['Vetted repairs & vendors', 'Safety audits & fittings', 'Cameras & fall alerts'],
  },
  addon: {
    title: 'Add-ons on demand',
    items: ['Physiotherapy & nutrition', 'Vaccinations & check-ups', 'Legal papers & senior travel'],
  },
};

/** Care hub: one status line per service area. */
export async function summary(circleId: string) {
  const counts = await care.openTaskCounts(circleId);
  const byArea = new Map(counts.map((c) => [c.area, c]));
  return {
    areas: Object.entries(AREA_LABELS).map(([area, meta]) => {
      const c = byArea.get(area as never);
      return {
        area,
        title: meta.title,
        items: meta.items,
        open: c?.open ?? 0,
        needs_family: c?.needs_family ?? 0,
        next_due: c?.next_due ?? null,
      };
    }),
  };
}

/** Services screen: what the plan entitles them to, and what is live right now. */
export async function services(circleId: string) {
  const [sub, counts] = await Promise.all([reports.subscription(circleId), care.openTaskCounts(circleId)]);
  const byArea = new Map(counts.map((c) => [c.area, c]));
  return {
    plan: sub ? { code: sub.plan_code, name: sub.name } : null,
    areas: Object.entries(AREA_LABELS).map(([area, meta]) => ({
      area,
      title: meta.title,
      items: meta.items,
      status: statusLine(byArea.get(area as never)),
    })),
  };
}

function statusLine(c?: { open: number; needs_family: number; next_due: string | null }): string {
  if (!c || c.open === 0) return 'Nothing pending';
  if (c.needs_family > 0) return `${c.needs_family} waiting on you`;
  if (c.next_due) return `Next: ${DateTime.fromISO(c.next_due).toFormat('d LLL')}`;
  return `${c.open} in progress`;
}

export type Dose = { due_at: Date; label: string | null; logged: boolean; taken: boolean };

/**
 * Every dose due today: the schedule laid over what has been logged, so tonight's
 * tablet is visible (and can be ticked off) before anyone has written it down.
 */
export async function todaysMedicines(circleId: string, zone: string) {
  const [meds, logs] = await Promise.all([
    care.activeMedications(circleId),
    care.dosesBetween(circleId, startOfDayIn(zone), endOfDayIn(zone)),
  ]);
  const today = DateTime.now().setZone(zone).startOf('day');

  return meds.map((m) => {
    const doses = new Map<number, Dose>();
    for (const slot of m.schedule ?? []) {
      const [hour, minute] = slot.time.split(':').map(Number);
      const due = today.set({ hour, minute }).toJSDate();
      doses.set(due.getTime(), { due_at: due, label: slot.label ?? null, logged: false, taken: false });
    }
    for (const log of logs.filter((l) => l.medication_id === m.id)) {
      const at = log.due_at.getTime();
      doses.set(at, { due_at: log.due_at, label: doses.get(at)?.label ?? null, logged: true, taken: Boolean(log.taken_at) });
    }
    return {
      id: m.id, name: m.name, dose: m.dose,
      doses: [...doses.values()].sort((a, b) => a.due_at.getTime() - b.due_at.getTime()),
    };
  });
}

/** Health & visits. */
export async function health(circleId: string, zone: string) {
  const [upcoming, unfinished, past, medicines, vitals] = await Promise.all([
    care.upcomingAppointments(circleId),
    care.unfinishedAppointments(circleId),
    care.pastAppointments(circleId, 3),
    todaysMedicines(circleId, zone),
    care.latestVitals(circleId, 1),
  ]);

  const card = (a: any) => ({
    id: a.id, kind: a.kind, title: a.title, clinician: a.clinician, facility: a.facility,
    scheduled_for: a.scheduled_for, escort: a.escort_name, transport: a.transport,
  });
  return {
    upcoming: upcoming.map(card),
    awaiting_summary: unfinished.map(card),
    medicines_today: medicines,
    last_visit: past[0]
      ? {
          id: (past[0] as any).id, title: (past[0] as any).title, at: (past[0] as any).scheduled_for,
          summary: (past[0] as any).summary, document_id: (past[0] as any).document_id,
        }
      : null,
    vitals: vitals[0] ?? null,
  };
}

/** Money & paperwork, grouped the way the screen reads. */
export async function finance(circleId: string) {
  const [tasks, policies, scams] = await Promise.all([
    care.tasksByArea(circleId, 'finance'),
    care.policies(circleId),
    care.scamReports(circleId),
  ]);
  const group = (kinds: string[]) => tasks.filter((t: any) => kinds.includes(t.kind));
  return {
    bills: group(['bill', 'utility', 'property_tax']),
    banking: group(['fd_renewal', 'bank', 'kyc', 'passbook']),
    pension_insurance: group(['life_certificate', 'insurance_premium']),
    policies,
    scam_reports: scams,
    done_this_month: tasks.filter((t: any) => t.status === 'done').length,
  };
}

/** Home safety. */
export async function safety(circleId: string) {
  const [audit, history, devices, repairs] = await Promise.all([
    care.latestAudit(circleId),
    care.auditHistory(circleId),
    care.devicesFor(circleId),
    care.tasksByArea(circleId, 'safety'),
  ]);
  return {
    audit: audit
      ? { scored_on: audit.scored_on, score: audit.score, findings: audit.findings, next_due_on: audit.next_due_on }
      : null,
    history,
    devices,
    repairs,
  };
}

/** A document the family is allowed to open, with a short-lived signed URL. */
export async function document(circleId: string, mediaId: string) {
  const m = await feed.getMedia(mediaId);
  if (!m || m.circle_id !== circleId) return null;
  return {
    id: m.id, kind: m.kind, mime_type: m.mime_type, bytes: m.bytes, caption: m.caption,
    created_at: m.created_at, url: await storage.signedReadUrl(m.storage_key),
  };
}
