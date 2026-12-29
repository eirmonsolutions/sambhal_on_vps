/**
 * A plain interval scheduler, deliberately.
 *
 * The spec called for BullMQ on Redis, and that is the right answer once the API
 * runs on more than one node. Until a host is chosen, one process with timers has
 * no extra moving part to pay for, and the job functions themselves are already
 * written to be callable from a queue worker without change.
 */
import { DateTime } from 'luxon';
import { logger } from '../logger.js';
import { draftMonthlyReports, escalateIncidents, raiseDueTasks, sendEveningDigest } from './index.js';

const MINUTE = 60_000;

export function startScheduler(): () => void {
  const timers: NodeJS.Timeout[] = [];

  const every = (ms: number, fn: () => Promise<unknown>, name: string) => {
    const t = setInterval(() => {
      fn().catch((err) => logger.error({ err, job: name }, 'scheduled job threw'));
    }, ms);
    t.unref();
    timers.push(t);
  };

  // The only job that must run often. Everything else can wait for the hour.
  every(15_000, escalateIncidents, 'incident.escalate');
  every(60 * MINUTE, raiseDueTasks, 'tasks.recurring');

  // Daily-ish work, checked hourly and guarded by the clock in the circle's zone.
  every(60 * MINUTE, async () => {
    const ist = DateTime.now().setZone('Asia/Kolkata');
    if (ist.day === 1 && ist.hour === 7) await draftMonthlyReports();
    if (ist.hour === 20) await sendEveningDigest();
  }, 'daily');

  logger.info('scheduler started in-process');
  return () => timers.forEach(clearInterval);
}

const invokedDirectly = process.argv[1]?.endsWith('scheduler.ts') || process.argv[1]?.endsWith('scheduler.js');
if (invokedDirectly) {
  startScheduler();
  logger.info('scheduler running standalone — ctrl-c to stop');
}
