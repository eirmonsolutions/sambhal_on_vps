import { DateTime } from 'luxon';
import { many, one, query } from '../db/pool.js';
import { logger } from '../logger.js';
import { config } from '../config.js';
import * as emergency from '../repos/emergency.repo.js';
import * as careRepo from '../repos/care.repo.js';
import * as reportsRepo from '../repos/reports.repo.js';
import * as reportsSvc from '../services/reports.service.js';
import { notifyFamily, smsFamily } from '../services/notify.service.js';
import { monthKey } from '../lib/time.js';

export type JobResult = { job: string; handled: number; detail?: unknown };

async function recordRun(job: string, fn: () => Promise<JobResult>): Promise<JobResult> {
  const started = await one<{ id: string }>('insert into job_runs (job) values ($1) returning id', [job]);
  try {
    const result = await fn();
    await query('update job_runs set finished_at = now(), ok = true, detail = $2 where id = $1', [
      started!.id, JSON.stringify(result),
    ]);
    if (result.handled) logger.info(result, `job ${job}`);
    return result;
  } catch (err) {
    await query('update job_runs set finished_at = now(), ok = false, detail = $2 where id = $1', [
      started!.id, JSON.stringify({ error: (err as Error).message }),
    ]);
    logger.error({ err, job }, 'job failed');
    throw err;
  }
}

/**
 * An incident nobody has picked up is the one alarm that matters more than the
 * rest. At 90 seconds we escalate inside Sambhal; at 180 we stop trusting the
 * app and fall back to SMS to the family.
 */
export const escalateIncidents = (): Promise<JobResult> =>
  recordRun('incident.escalate', async () => {
    let handled = 0;

    for (const incident of await emergency.unacknowledgedOlderThan(config.INCIDENT_ACK_ESCALATE_SEC)) {
      const already = await emergency.escalationMarked(incident.id, 'supervisor');
      if (already?.marked) continue;
      await emergency.addEvent({
        incidentId: incident.id, actor: 'system', event: 'escalated',
        detail: 'supervisor — no desk acknowledgement within the window',
      });
      await notifyFamily({
        circleId: incident.circle_id,
        category: 'emergency',
        title: 'We are escalating',
        body: 'A supervisor has been brought in. We will call you.',
        link: `sambhal://incident/${incident.id}`,
      });
      handled += 1;
    }

    for (const incident of await emergency.unacknowledgedOlderThan(config.INCIDENT_SMS_FALLBACK_SEC)) {
      const already = await emergency.escalationMarked(incident.id, 'sms');
      if (already?.marked) continue;
      await emergency.addEvent({
        incidentId: incident.id, actor: 'system', event: 'escalated',
        detail: 'sms — falling back to text message to the family',
      });
      await smsFamily(
        incident.circle_id,
        'Sambhal: an emergency alert is open and our desk has not answered yet. We are calling you now. 24/7 line +91 62390 07595.',
      );
      handled += 1;
    }

    return { job: 'incident.escalate', handled };
  });

/** Raise the next instance of anything recurring: bills, FD renewals, audits. */
export const raiseDueTasks = (): Promise<JobResult> =>
  recordRun('tasks.recurring', async () => {
    const due = await careRepo.recurringDue();
    let handled = 0;
    for (const t of due) {
      const next = t.recurrence === 'yearly'
        ? DateTime.fromISO(t.due_on, { zone: 'utc' }).plus({ years: 1 })
        : DateTime.fromISO(t.due_on, { zone: 'utc' }).plus({ months: 1 });
      await careRepo.createTask({
        circleId: t.circle_id,
        area: t.area,
        kind: t.kind,
        title: t.title,
        dueOn: next.toJSDate(),
        amountInr: t.amount_inr ?? undefined,
        recurrence: t.recurrence,
      });
      handled += 1;
    }
    return { job: 'tasks.recurring', handled };
  });

/** On the 1st, draft every active circle's report so a coordinator only has to write the narrative. */
export const draftMonthlyReports = (): Promise<JobResult> =>
  recordRun('reports.draft', async () => {
    const circles = await many<{ id: string }>("select id from care_circles where status = 'active'");
    const month = monthKey(DateTime.now().minus({ months: 1 }).toJSDate());
    let handled = 0;
    for (const c of circles) {
      const existing = await reportsRepo.reportFor(c.id, month);
      if (existing?.published_at) continue;
      await reportsSvc.draft(c.id, month);
      handled += 1;
    }
    return { job: 'reports.draft', handled, detail: { month } };
  });

/** Batch the quiet categories into one evening push instead of a trickle all day. */
export const sendEveningDigest = (): Promise<JobResult> =>
  recordRun('notify.digest', async () => {
    const rows = await many<{ circle_id: string; count: number }>(
      `select circle_id, count(*)::int as count
         from updates
        where occurred_at > now() - interval '24 hours'
          and kind in ('money','photo','task') and superseded_by is null
        group by circle_id`,
    );
    for (const r of rows) {
      await notifyFamily({
        circleId: r.circle_id,
        category: 'money',
        title: 'Today at a glance',
        body: `${r.count} thing${r.count === 1 ? '' : 's'} handled today. Tap to read.`,
        link: 'sambhal://updates',
      });
    }
    return { job: 'notify.digest', handled: rows.length };
  });
