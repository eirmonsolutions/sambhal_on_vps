import type { AddFamilyMemberBody, CreateFamilyBody, CreateStaffBody, UpdateFamilyBody, UpdateStaffBody } from '@sambhal/types';
import type { z } from 'zod';
import { one, query, tx, type Queryable } from '../db/pool.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import * as admin from '../repos/admin.repo.js';
import * as audit from '../repos/audit.repo.js';
import * as circles from '../repos/circles.repo.js';
import * as users from '../repos/users.repo.js';

type Person = { full_name: string; phone_e164: string; timezone?: string; locale?: 'en' | 'hi' | 'pa' };

/**
 * The account behind a family member's number. A number already in use keeps its
 * own name and settings: one person may look after two parents.
 */
async function familyAccount(p: Person, c: Queryable): Promise<users.UserRow> {
  const found = await users.findByPhone(p.phone_e164, c);
  if (found?.is_staff) throw conflict(`${p.phone_e164} belongs to a staff account (${found.full_name}). Use a different number.`);
  if (found?.disabled_at) throw conflict(`The account for ${p.phone_e164} is closed.`);
  return found ?? (await users.createUser({ phone: p.phone_e164, fullName: p.full_name, timezone: p.timezone, locale: p.locale }, c))!;
}

async function activeStaff(userId: string, c?: Queryable): Promise<users.UserRow> {
  const u = await users.findById(userId, c);
  if (!u?.is_staff || u.disabled_at) throw badRequest('Only active Sambhal staff can be a coordinator.');
  return u;
}

async function mustExist(circleId: string, c: Queryable) {
  // Locked, so two admins changing one family take turns.
  const row = await one<circles.CircleRow>('select * from care_circles where id = $1 for update', [circleId], c);
  if (!row) throw notFound('That family');
  return row;
}

export const createFamily = (actorId: string, body: z.infer<typeof CreateFamilyBody>) => tx(async (c) => {
  if (body.elder.phone_e164 && body.elder.phone_e164 === body.owner.phone_e164) {
    throw badRequest('The parent and the family contact need different numbers.', [{ path: 'elder.phone_e164', message: 'Same as the family contact.' }]);
  }
  if (body.coordinator_id) await activeStaff(body.coordinator_id, c);
  const owner = await familyAccount(body.owner, c);
  const circle = (await admin.createCircle({
    elderName: body.elder.full_name, dob: body.elder.dob, city: body.elder.city, address: body.elder.address,
  }, c))!;
  await circles.addMember({ circleId: circle.id, userId: owner.id, role: 'owner', relationship: body.owner.relationship ?? undefined, invitedBy: actorId }, c);
  if (body.elder.phone_e164) {
    const elder = await familyAccount({ full_name: body.elder.full_name, phone_e164: body.elder.phone_e164, locale: body.elder.locale }, c);
    await circles.addMember({ circleId: circle.id, userId: elder.id, role: 'elder', relationship: 'self', invitedBy: actorId }, c);
  }
  if (body.coordinator_id) await circles.assignCoordinator(circle.id, body.coordinator_id, c);
  if (body.plan_code) await admin.setPlan(circle.id, body.plan_code, body.billing_ccy, c);
  await audit.record({ actorId, circleId: circle.id, action: 'admin.family.create', entity: 'circle', entityId: circle.id }, c);
  return circle.id;
});

export const updateFamily = (actorId: string, circleId: string, body: z.infer<typeof UpdateFamilyBody>) => tx(async (c) => {
  const before = await mustExist(circleId, c);
  if (body.status === 'ended' && await one("select 1 from incidents where circle_id = $1 and status in ('open','on_site','hospital')", [circleId], c)) {
    throw conflict('There is a live emergency for this family. Close it before ending their care.');
  }
  const { plan_code, billing_ccy, ...details } = body;
  await admin.patch('care_circles', circleId, details, c);
  if (plan_code !== undefined) {
    const now = await one<{ plan_code: string; billing_ccy: string }>('select plan_code, billing_ccy from subscriptions where circle_id = $1 and ended_on is null', [circleId], c);
    const ccy = billing_ccy ?? now?.billing_ccy ?? 'INR';
    if ((now?.plan_code ?? null) !== plan_code || (now && now.billing_ccy !== ccy)) await admin.setPlan(circleId, plan_code, ccy, c);
  }
  const changed = Object.keys(body).filter((k) => !(k in before) || (before as Record<string, unknown>)[k] !== (body as Record<string, unknown>)[k]);
  await audit.record({
    actorId, circleId, action: 'admin.family.update', entity: 'circle', entityId: circleId,
    diff: { changed, ...(body.status && body.status !== before.status ? { from: before.status, to: body.status } : {}) },
  }, c);
});

export const addMember = (actorId: string, circleId: string, body: z.infer<typeof AddFamilyMemberBody>) => tx(async (c) => {
  await mustExist(circleId, c);
  const user = await familyAccount(body, c);
  const has = await one('select 1 from circle_members where circle_id = $1 and user_id = $2 and revoked_at is null', [circleId, user.id], c);
  if (has) throw conflict(`${user.full_name} is already in this family.`);
  if (body.role === 'elder' && await one("select 1 from circle_members where circle_id = $1 and role = 'elder' and revoked_at is null", [circleId], c)) {
    throw conflict('This family already has a sign-in for the parent.');
  }
  await circles.addMember({
    circleId, userId: user.id, role: body.role, invitedBy: actorId,
    relationship: body.role === 'elder' ? 'self' : body.relationship ?? undefined,
  }, c);
  await audit.record({ actorId, circleId, action: 'admin.member.add', entity: 'user', entityId: user.id, diff: { role: body.role } }, c);
});

export const removeMember = (actorId: string, circleId: string, userId: string) => tx(async (c) => {
  await mustExist(circleId, c);
  const m = await one<{ role: string }>('select role from circle_members where circle_id = $1 and user_id = $2 and revoked_at is null', [circleId, userId], c);
  if (!m || !['owner', 'member', 'elder'].includes(m.role)) throw notFound('That family member');
  if (m.role === 'owner') throw conflict('The account owner cannot be removed. End the family’s care instead.');
  await circles.revokeMember(circleId, userId, c);
  await audit.record({ actorId, circleId, action: 'admin.member.remove', entity: 'user', entityId: userId, diff: { role: m.role } }, c);
});

export const setCoordinator = (actorId: string, circleId: string, userId: string | null) => tx(async (c) => {
  await mustExist(circleId, c);
  if (userId) {
    await activeStaff(userId, c);
    await circles.assignCoordinator(circleId, userId, c);
  } else {
    await circles.clearCoordinator(circleId, c);
  }
  await audit.record({ actorId, circleId, action: userId ? 'coordinator.assign' : 'coordinator.clear', entity: 'user', entityId: userId }, c);
});

export const createStaff = (actorId: string, body: z.infer<typeof CreateStaffBody>) => tx(async (c) => {
  const found = await users.findByPhone(body.phone_e164, c);
  if (found) {
    throw conflict(found.is_staff
      ? `${found.full_name} already has a staff account with this number.`
      : 'This number belongs to a family account. Staff need a separate work number.');
  }
  const user = (await users.createUser({ phone: body.phone_e164, fullName: body.full_name, isStaff: true }, c))!;
  await admin.patch('users', user.id, { is_desk: body.is_desk, is_admin: body.is_admin }, c);
  await audit.record({ actorId, action: 'admin.staff.create', entity: 'user', entityId: user.id, diff: { name: body.full_name, is_desk: body.is_desk, is_admin: body.is_admin } }, c);
  return user.id;
});

export const updateStaff = (actorId: string, userId: string, body: z.infer<typeof UpdateStaffBody>) => tx(async (c) => {
  const user = await one<users.UserRow>('select * from users where id = $1 and is_staff for update', [userId], c);
  if (!user) throw notFound('That staff member');
  // Whoever is signed in stays an admin, so there is always at least one left.
  if (userId === actorId && (body.disabled || body.is_admin === false)) throw conflict('You cannot remove your own admin access. Ask another admin.');
  if (body.disabled) {
    const { rows } = await query<{ elder_name: string }>(
      `select c.elder_name from coordinator_assignments a join care_circles c on c.id = a.circle_id
        where a.user_id = $1 and a.ended_at is null and c.status <> 'ended' order by 1`, [userId], c);
    if (rows.length) throw conflict(`${user.full_name} still looks after ${rows.map((r) => r.elder_name).join(', ')}. Give them a new coordinator first.`);
    await query("update circle_members set revoked_at = now() where user_id = $1 and role in ('coordinator','desk') and revoked_at is null", [userId], c);
    await users.revokeAllForUser(userId, c);
    await users.deleteAllPushTokens(userId, c);
  }
  if (body.is_desk === false) await query("update circle_members set revoked_at = now() where user_id = $1 and role = 'desk' and revoked_at is null", [userId], c);
  await admin.patch('users', userId, {
    full_name: body.full_name, is_desk: body.is_desk, is_admin: body.is_admin,
    disabled_at: body.disabled === undefined ? undefined : body.disabled ? new Date() : null,
  }, c);
  await audit.record({ actorId, action: 'admin.staff.update', entity: 'user', entityId: userId, diff: { name: body.full_name ?? user.full_name, ...body } }, c);
});
