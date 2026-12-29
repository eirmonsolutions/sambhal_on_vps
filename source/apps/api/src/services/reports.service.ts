import { DateTime } from 'luxon';
import * as reports from '../repos/reports.repo.js';
import * as care from '../repos/care.repo.js';
import * as emergency from '../repos/emergency.repo.js';
import * as circles from '../repos/circles.repo.js';
import { notFound, roleForbidden } from '../lib/errors.js';
import { notifyFamily } from './notify.service.js';
import { storage } from '../providers/storage.js';

/** The numbers at the top of the monthly report, computed from what actually happened. */
export async function statsFor(circleId: string, month: string) {
  const from = DateTime.fromISO(month, { zone: 'Asia/Kolkata' }).startOf('month');
  const to = from.plus({ months: 1 });
  const [visits, calls, doctor, videoCalls, tasksDone, incidents, adherence, vitals] = await Promise.all([
    reports.countUpdates(circleId, ['visit'], from.toJSDate(), to.toJSDate()),
    reports.countUpdates(circleId, ['call'], from.toJSDate(), to.toJSDate()),
    reports.countUpdates(circleId, ['doctor'], from.toJSDate(), to.toJSDate()),
    reports.countUpdates(circleId, ['video_call'], from.toJSDate(), to.toJSDate()),
    care.tasksDoneBetween(circleId, from.toJSDate(), to.toJSDate()),
    emergency.countBetween(circleId, from.toJSDate(), to.toJSDate()),
    care.adherence(circleId, from.toJSDate(), to.toJSDate()),
    care.vitalsAverage(circleId, from.toJSDate(), to.toJSDate()),
  ]);

  return {
    visits: visits?.count ?? 0,
    calls: calls?.count ?? 0,
    doctor_visits: doctor?.count ?? 0,
    video_calls: videoCalls?.count ?? 0,
    tasks_done: tasksDone?.count ?? 0,
    emergencies: incidents?.count ?? 0,
    doses_due: adherence?.due ?? 0,
    doses_taken: adherence?.taken ?? 0,
    bp_systolic: vitals?.systolic ?? null,
    bp_diastolic: vitals?.diastolic ?? null,
    weight_kg: vitals?.weight_kg ?? null,
    fasting_sugar: vitals?.fasting_sugar ?? null,
  };
}

export async function read(circleId: string, month: string) {
  const row = await reports.reportFor(circleId, month);
  if (!row) {
    // No report yet for that month: return the live numbers so the screen has something true.
    return { month, published_at: null, narrative: null, stats: await statsFor(circleId, month), recommendations: [], pdf_url: null };
  }
  return {
    month: row.month,
    published_at: row.published_at,
    narrative: row.published_at ? row.narrative : null,
    stats: row.stats,
    recommendations: row.published_at ? row.recommendations : [],
    pdf_url: row.pdf_media_id ? await storage.signedReadUrl(`reports/${row.id}.pdf`) : null,
  };
}

export const months = (circleId: string) => reports.listMonths(circleId);

/** Coordinator drafts, then publishes. Publishing is what the family sees. */
export async function draft(circleId: string, month: string) {
  const stats = await statsFor(circleId, month);
  const existing = await reports.reportFor(circleId, month);
  const created = await reports.upsertDraft({
    circleId,
    month,
    narrative: existing?.narrative ?? '',
    stats,
    recommendations: existing?.recommendations ?? [],
  });
  return { id: created?.id ?? existing?.id, month, stats };
}

export async function publish(input: {
  circleId: string;
  month: string;
  byUserId: string;
  narrative: string;
  recommendations: string[];
}) {
  const stats = await statsFor(input.circleId, input.month);
  const draftRow = await reports.upsertDraft({
    circleId: input.circleId,
    month: input.month,
    narrative: input.narrative,
    stats,
    recommendations: input.recommendations,
  });
  const id = draftRow?.id ?? (await reports.reportFor(input.circleId, input.month))?.id;
  if (!id) throw notFound('That report');

  const published = await reports.publish(id, input.byUserId);
  if (!published) throw roleForbidden('That report has already been published.');

  const circle = await circles.get(input.circleId);
  await notifyFamily({
    circleId: input.circleId,
    category: 'reports',
    title: `${DateTime.fromISO(input.month).toFormat('LLLL')} report is ready`,
    body: `How ${circle?.elder_name ?? 'your parent'} has been this month, in ${stats.visits} visits and ${stats.calls} calls.`,
    link: `sambhal://report/${input.month}`,
  });

  return { id, month: input.month, published_at: new Date().toISOString(), stats };
}
