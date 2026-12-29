import { Router } from 'express';
import { NotificationPrefsBody } from '@sambhal/types';
import { handler, ok, parse } from '../lib/http.js';
import { requireAuth } from '../middleware/auth.js';
import * as users from '../repos/users.repo.js';
import * as feed from '../repos/feed.repo.js';
import * as requests from '../repos/requests.repo.js';
import { defaultPrefs } from '../services/notify.service.js';

export const meRoutes = Router();
meRoutes.use(requireAuth);

meRoutes.get(
  '/me',
  handler(async (req, res) => {
    const me = await users.findById(req.actor!.id);
    const circles = await users.circlesFor(req.actor!.id);
    const prefs = await users.getPrefs(req.actor!.id);

    const withCounts = await Promise.all(
      circles.map(async (c) => ({
        ...c,
        unread_messages: (await feed.unreadCount(c.id, req.actor!.id))?.count ?? 0,
        open_requests: (await requests.openCount(c.id))?.count ?? 0,
      })),
    );

    ok(res, {
      user: me && {
        id: me.id, full_name: me.full_name, phone_e164: me.phone_e164, email: me.email,
        locale: me.locale, timezone: me.timezone, is_staff: me.is_staff, is_admin: me.is_admin,
      },
      circles: withCounts,
      notification_prefs: { ...defaultPrefs(), ...(prefs?.prefs ?? {}) },
    });
  }),
);

meRoutes.patch(
  '/me/notification-prefs',
  handler(async (req, res) => {
    const body = parse(NotificationPrefsBody, req.body);
    const current = await users.getPrefs(req.actor!.id);
    const merged = { ...defaultPrefs(), ...(current?.prefs ?? {}), ...body.prefs };
    const saved = await users.setPrefs(req.actor!.id, merged);
    ok(res, { notification_prefs: saved?.prefs });
  }),
);
