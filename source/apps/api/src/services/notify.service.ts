import type { NotificationCategory } from '@sambhal/types';
import { push, type PushChannel } from '../providers/push.js';
import { sms } from '../providers/sms.js';
import * as users from '../repos/users.repo.js';
import * as circles from '../repos/circles.repo.js';
import { logger } from '../logger.js';

/**
 * Categories default to on, except the three that are noisy enough to batch.
 * Emergency is not in this map at all: it is never optional.
 */
const DEFAULTS: Record<NotificationCategory, boolean> = {
  emergency: true, visits: true, health: true, reports: true, approvals: true,
  money: false, photos: false,
};

export type Notice = {
  circleId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link?: string;
  /** Skip this person — usually whoever caused the event. */
  exceptUserId?: string;
};

/** Send to every family member of a circle who has that category switched on. */
export async function notifyFamily(n: Notice): Promise<{ sent: number }> {
  const recipients = (await circles.familyUserIds(n.circleId)).filter((id) => id !== n.exceptUserId);
  if (!recipients.length) return { sent: 0 };

  const wanted: string[] = [];
  for (const id of recipients) {
    const row = await users.getPrefs(id);
    const prefs = { ...DEFAULTS, ...(row?.prefs ?? {}) };
    if (n.category === 'emergency' || prefs[n.category]) wanted.push(id);
  }
  if (!wanted.length) return { sent: 0 };

  const tokens = (await users.pushTokensFor(wanted)).map((t) => t.token);
  const channel: PushChannel = n.category === 'emergency' ? 'sambhal_emergency' : 'sambhal_care';
  if (!tokens.length) {
    logger.info({ circleId: n.circleId, category: n.category }, 'notice with no registered devices');
    return { sent: 0 };
  }
  return push.send({ tokens, channel, title: n.title, body: n.body, link: n.link, data: { circle_id: n.circleId } });
}

/** Last resort when nobody has acknowledged an incident. */
export async function smsFamily(circleId: string, message: string): Promise<void> {
  const ids = await circles.familyUserIds(circleId);
  for (const id of ids) {
    const u = await users.findById(id);
    if (u) await sms.send(u.phone_e164, message);
  }
}

export const defaultPrefs = (): Record<string, boolean> => ({ ...DEFAULTS });
