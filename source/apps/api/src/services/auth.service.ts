import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { tx } from '../db/pool.js';
import { badRequest, rateLimited, unauthenticated } from '../lib/errors.js';
import { hashToken, newRefreshToken, signAccessToken } from '../lib/jwt.js';
import { sms } from '../providers/sms.js';
import * as users from '../repos/users.repo.js';
import * as circles from '../repos/circles.repo.js';
import * as audit from '../repos/audit.repo.js';

const hashCode = (phone: string, code: string) =>
  createHash('sha256').update(`${phone}:${code}:${config.JWT_SECRET}`).digest('hex');

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
};

/**
 * Always answers the same way, known number or not. The endpoint must not double
 * as a way of discovering who is a Sambhal customer.
 */
export async function requestCode(phone: string): Promise<{ echo?: string; office?: boolean }> {
  // Codes come from the office, so asking here must not replace one already read out.
  if (config.SMS_PROVIDER === 'office') return { office: true };

  const recent = await users.latestOtp(phone);
  if (recent?.locked_until && recent.locked_until > new Date()) {
    throw rateLimited(Math.ceil((recent.locked_until.getTime() - Date.now()) / 1000));
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const expiresAt = new Date(Date.now() + config.OTP_TTL_MIN * 60_000);
  await users.createOtp(phone, hashCode(phone, code), expiresAt);
  await sms.send(phone, `${code} is your Sambhal code. It expires in ${config.OTP_TTL_MIN} minutes.`);

  return config.OTP_ECHO_IN_RESPONSE && !config.isProd ? { echo: code } : {};
}

/**
 * A code for an admin to pass on by phone. Only for numbers that can already sign in;
 * the audit log keeps who made it and for whom, never the code.
 */
export async function officeCode(phone: string, actorId?: string): Promise<{ code: string; name: string; expires_at: string }> {
  return tx(async (c) => {
    const user = await users.findByPhone(phone, c);
    if (user?.disabled_at) throw badRequest('This account is closed.');
    const invite = user ? undefined : (await circles.pendingInvitesFor(phone, c))[0];
    if (!user && !invite) throw badRequest('This number is not on any Sambhal account.');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(Date.now() + config.OFFICE_CODE_TTL_MIN * 60_000);
    await users.createOtp(phone, hashCode(phone, code), expiresAt, c);
    const name = user?.full_name ?? invite!.full_name;
    await audit.record({ actorId, action: 'admin.sign_in_code', entity: 'user', entityId: user?.id, diff: { name } }, c);
    return { code, name, expires_at: expiresAt.toISOString() };
  });
}

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: { id: string; full_name: string; locale: string; timezone: string; is_staff: boolean; is_admin: boolean };
  circles: { id: string; role: string; elder_name: string; city: string; timezone: string }[];
};

export async function verifyCode(input: {
  phone: string;
  code: string;
  device: { id: string; platform: 'ios' | 'android' | 'web'; name?: string };
}): Promise<Session> {
  const otp = await users.latestOtp(input.phone);
  if (!otp) throw badRequest('That code is not valid. Ask for a new one.');
  if (otp.locked_until && otp.locked_until > new Date()) {
    throw rateLimited(Math.ceil((otp.locked_until.getTime() - Date.now()) / 1000));
  }
  if (otp.consumed_at) throw badRequest('That code has already been used.');
  if (otp.expires_at < new Date()) throw badRequest('That code has expired. Ask for a new one.');

  if (!safeEqual(otp.code_hash, hashCode(input.phone, input.code))) {
    const attempts = otp.attempts + 1;
    const lock = attempts >= config.OTP_MAX_ATTEMPTS
      ? new Date(Date.now() + config.OTP_LOCKOUT_MIN * 60_000)
      : null;
    await users.bumpOtpAttempt(otp.id, lock);
    if (lock) throw rateLimited(config.OTP_LOCKOUT_MIN * 60, 'Too many attempts. Try again in a little while.');
    throw badRequest(`That code is not right. ${config.OTP_MAX_ATTEMPTS - attempts} attempts left.`);
  }

  return tx(async (client) => {
    await users.consumeOtp(otp.id, client);

    let user = await users.findByPhone(input.phone, client);

    // A pending invite is what turns an unknown number into a member of a circle.
    const invites = await circles.pendingInvitesFor(input.phone, client);
    if (!user) {
      const first = invites[0];
      if (!first) {
        throw unauthenticated('This number is not on any Sambhal account yet. Ask your family to invite you, or request a callback.');
      }
      user = await users.createUser({ phone: input.phone, fullName: first.full_name }, client);
    }
    if (!user) throw unauthenticated('Could not start a session.');
    if (user.disabled_at) throw unauthenticated('This account is closed.');

    for (const invite of invites) {
      await circles.addMember(
        { circleId: invite.circle_id, userId: user.id, role: invite.role, relationship: invite.relationship ?? undefined, invitedBy: invite.invited_by },
        client,
      );
      await circles.markInviteAccepted(invite.id, client);
    }

    const session = await issueSession(user, input.device, client);
    await audit.record({ actorId: user.id, action: 'auth.sign_in', entity: 'user', entityId: user.id, diff: { device: input.device.platform } }, client);
    return session;
  });
}

export async function refresh(rawToken: string, device: { id: string; platform: 'ios' | 'android' | 'web' }): Promise<Session> {
  const existing = await users.findRefresh(hashToken(rawToken));
  if (!existing || existing.revoked_at || existing.expires_at < new Date()) {
    throw unauthenticated('Please sign in again.');
  }
  const user = await users.findById(existing.user_id);
  if (!user || user.disabled_at) throw unauthenticated('Please sign in again.');

  return tx(async (client) => {
    const session = await issueSession(user, { ...device, name: undefined }, client);
    const fresh = await users.findRefresh(hashToken(session.refresh_token), client);
    await users.rotateRefresh(existing.id, fresh!.id, client);
    return session;
  });
}

export async function signOut(userId: string, rawToken: string | undefined, deviceId: string | undefined): Promise<void> {
  if (rawToken) {
    const row = await users.findRefresh(hashToken(rawToken));
    if (row && row.user_id === userId) await users.revokeRefresh(row.id);
  }
  if (deviceId) await users.deletePushTokensForDevice(userId, deviceId);
  await audit.record({ actorId: userId, action: 'auth.sign_out' });
}

async function issueSession(
  user: users.UserRow,
  device: { id: string; platform: 'ios' | 'android' | 'web'; name?: string },
  client: Parameters<typeof users.storeRefresh>[1],
): Promise<Session> {
  const memberships = await users.circlesFor(user.id, client);
  const { token, hash } = newRefreshToken();
  await users.storeRefresh(
    {
      userId: user.id,
      hash,
      deviceId: device.id,
      platform: device.platform,
      deviceName: device.name,
      expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
    client,
  );

  return {
    access_token: signAccessToken({
      sub: user.id,
      staff: user.is_staff,
      circles: memberships.map((m) => ({ id: m.id, role: m.role })),
    }),
    refresh_token: token,
    expires_in: config.ACCESS_TOKEN_TTL_MIN * 60,
    user: {
      id: user.id,
      full_name: user.full_name,
      locale: user.locale,
      timezone: user.timezone,
      is_staff: user.is_staff,
      is_admin: user.is_admin,
    },
    circles: memberships.map((m) => ({
      id: m.id, role: m.role, elder_name: m.elder_name, city: m.city, timezone: m.timezone,
    })),
  };
}
