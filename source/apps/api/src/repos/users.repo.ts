import { many, one, query, type Queryable } from '../db/pool.js';
import type { Locale, Role } from '@sambhal/types';

export type UserRow = {
  id: string;
  phone_e164: string;
  full_name: string;
  email: string | null;
  locale: Locale;
  timezone: string;
  is_staff: boolean;
  is_admin: boolean;
  is_desk: boolean;
  disabled_at: Date | null;
};

export const findByPhone = (phone: string, c?: Queryable) =>
  one<UserRow>('select * from users where phone_e164 = $1', [phone], c);

export const findById = (id: string, c?: Queryable) =>
  one<UserRow>('select * from users where id = $1', [id], c);

export const createUser = (
  u: { phone: string; fullName: string; locale?: Locale; timezone?: string; isStaff?: boolean },
  c?: Queryable,
) =>
  one<UserRow>(
    `insert into users (phone_e164, full_name, locale, timezone, is_staff)
     values ($1, $2, coalesce($3,'en'), coalesce($4,'Asia/Kolkata'), coalesce($5,false))
     returning *`,
    [u.phone, u.fullName, u.locale ?? null, u.timezone ?? null, u.isStaff ?? false],
    c,
  );

export const circlesFor = (userId: string, c?: Queryable) =>
  many<{ id: string; role: Role; elder_name: string; city: string; timezone: string; status: string }>(
    `select c.id, m.role, c.elder_name, c.city, c.timezone, c.status
       from circle_members m
       join care_circles c on c.id = m.circle_id
      where m.user_id = $1 and m.revoked_at is null
      order by m.joined_at`,
    [userId],
    c,
  );

/* ------------------------------------------------------------------- otp */

export const latestOtp = (phone: string, c?: Queryable) =>
  one<{ id: string; code_hash: string; expires_at: Date; attempts: number; consumed_at: Date | null; locked_until: Date | null }>(
    `select id, code_hash, expires_at, attempts, consumed_at, locked_until
       from otp_codes where phone_e164 = $1 order by created_at desc limit 1`,
    [phone],
    c,
  );

export const createOtp = (phone: string, codeHash: string, expiresAt: Date, c?: Queryable) =>
  one<{ id: string }>(
    'insert into otp_codes (phone_e164, code_hash, expires_at) values ($1,$2,$3) returning id',
    [phone, codeHash, expiresAt],
    c,
  );

export const bumpOtpAttempt = (id: string, lockedUntil: Date | null, c?: Queryable) =>
  query('update otp_codes set attempts = attempts + 1, locked_until = $2 where id = $1', [id, lockedUntil], c);

export const consumeOtp = (id: string, c?: Queryable) =>
  query('update otp_codes set consumed_at = now() where id = $1', [id], c);

/* --------------------------------------------------------- refresh tokens */

export const storeRefresh = (
  r: { userId: string; hash: string; deviceId: string; platform: string; deviceName?: string; expiresAt: Date },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into refresh_tokens (user_id, token_hash, device_id, platform, device_name, expires_at)
     values ($1,$2,$3,$4,$5,$6) returning id`,
    [r.userId, r.hash, r.deviceId, r.platform, r.deviceName ?? null, r.expiresAt],
    c,
  );

export const findRefresh = (hash: string, c?: Queryable) =>
  one<{ id: string; user_id: string; device_id: string; platform: string; expires_at: Date; revoked_at: Date | null }>(
    'select id, user_id, device_id, platform, expires_at, revoked_at from refresh_tokens where token_hash = $1',
    [hash],
    c,
  );

export const rotateRefresh = (oldId: string, newId: string, c?: Queryable) =>
  query('update refresh_tokens set revoked_at = now(), rotated_to = $2, last_used_at = now() where id = $1', [oldId, newId], c);

export const revokeRefresh = (id: string, c?: Queryable) =>
  query('update refresh_tokens set revoked_at = now() where id = $1', [id], c);

export const revokeAllForUser = (userId: string, c?: Queryable) =>
  query('update refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null', [userId], c);

/* ------------------------------------------------------- push and prefs */

export const upsertPushToken = (
  t: { userId: string; token: string; platform: string; deviceId?: string },
  c?: Queryable,
) =>
  query(
    `insert into push_tokens (user_id, token, platform, device_id)
     values ($1,$2,$3,$4)
     on conflict (token) do update set user_id = excluded.user_id, last_seen_at = now()`,
    [t.userId, t.token, t.platform, t.deviceId ?? null],
    c,
  );

export const deletePushTokensForDevice = (userId: string, deviceId: string, c?: Queryable) =>
  query('delete from push_tokens where user_id = $1 and device_id = $2', [userId, deviceId], c);

export const deleteAllPushTokens = (userId: string, c?: Queryable) =>
  query('delete from push_tokens where user_id = $1', [userId], c);

export const pushTokensFor = (userIds: string[], c?: Queryable) =>
  many<{ user_id: string; token: string }>(
    'select user_id, token from push_tokens where user_id = any($1::uuid[])',
    [userIds],
    c,
  );

export const getPrefs = (userId: string, c?: Queryable) =>
  one<{ prefs: Record<string, boolean> }>('select prefs from notification_prefs where user_id = $1', [userId], c);

export const setPrefs = (userId: string, prefs: Record<string, boolean>, c?: Queryable) =>
  one<{ prefs: Record<string, boolean> }>(
    `insert into notification_prefs (user_id, prefs) values ($1,$2)
     on conflict (user_id) do update set prefs = excluded.prefs, updated_at = now()
     returning prefs`,
    [userId, JSON.stringify(prefs)],
    c,
  );
