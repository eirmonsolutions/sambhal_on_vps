import { Router } from 'express';
import { RefreshBody, RequestCodeBody, VerifyCodeBody } from '@sambhal/types';
import { handler, ok, parse } from '../lib/http.js';
import { clientIp, rateLimit } from '../middleware/rateLimit.js';
import { requireAuth } from '../middleware/auth.js';
import * as auth from '../services/auth.service.js';
import * as users from '../repos/users.repo.js';

export const authRoutes = Router();

authRoutes.post(
  '/auth/request-code',
  // Five codes an hour per number, and a wider net per IP for the obvious abuse.
  rateLimit({ windowSec: 3600, max: 5, key: (req) => `otp:${req.body?.phone_e164 ?? clientIp(req)}` }),
  rateLimit({ windowSec: 3600, max: 30, key: (req) => `otp-ip:${clientIp(req)}` }),
  handler(async (req, res) => {
    const body = parse(RequestCodeBody, req.body);
    const out = await auth.requestCode(body.phone_e164);
    // Always 202, known number or not: this endpoint must not reveal who is a customer.
    ok(res, { status: out.office ? 'ask_office' : 'sent', ...(out.echo ? { dev_code: out.echo } : {}) }, 202);
  }),
);

authRoutes.post(
  '/auth/verify',
  rateLimit({ windowSec: 900, max: 10, key: (req) => `verify:${req.body?.phone_e164 ?? clientIp(req)}` }),
  rateLimit({ windowSec: 900, max: 60, key: (req) => `verify-ip:${clientIp(req)}` }),
  handler(async (req, res) => {
    const body = parse(VerifyCodeBody, req.body);
    const session = await auth.verifyCode({ phone: body.phone_e164, code: body.code, device: body.device });
    ok(res, session);
  }),
);

authRoutes.post(
  '/auth/refresh',
  handler(async (req, res) => {
    const body = parse(RefreshBody, req.body);
    const device = {
      id: String(req.header('x-device-id') ?? 'unknown'),
      platform: (req.header('x-device-platform') as 'ios' | 'android' | 'web') ?? 'web',
    };
    ok(res, await auth.refresh(body.refresh_token, device));
  }),
);

authRoutes.post(
  '/auth/logout',
  requireAuth,
  handler(async (req, res) => {
    await auth.signOut(req.actor!.id, req.body?.refresh_token, req.header('x-device-id') ?? undefined);
    ok(res, { signed_out: true });
  }),
);

authRoutes.post(
  '/me/push-tokens',
  requireAuth,
  handler(async (req, res) => {
    const { token, platform, device_id } = req.body ?? {};
    if (!token || !platform) return ok(res, { registered: false }, 422);
    await users.upsertPushToken({ userId: req.actor!.id, token, platform, deviceId: device_id });
    ok(res, { registered: true });
  }),
);
