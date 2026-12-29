import { many, one, query, type Queryable } from '../db/pool.js';
import type { Role } from '@sambhal/types';

export type CircleRow = {
  id: string;
  elder_name: string;
  elder_dob: string | null;
  city: string;
  address: string | null;
  timezone: string;
  status: string;
  onboarding_step: number;
};

export const get = (id: string, c?: Queryable) =>
  one<CircleRow>('select * from care_circles where id = $1', [id], c);

export const members = (circleId: string, c?: Queryable) =>
  many<{ user_id: string; role: Role; relationship: string | null; full_name: string; phone_e164: string; timezone: string }>(
    `select m.user_id, m.role, m.relationship, u.full_name, u.phone_e164, u.timezone
       from circle_members m join users u on u.id = m.user_id
      where m.circle_id = $1 and m.revoked_at is null
      order by case m.role when 'owner' then 0 when 'member' then 1 when 'elder' then 2 else 3 end`,
    [circleId],
    c,
  );

/** Family members only — who gets told when something happens. */
export const familyUserIds = async (circleId: string, c?: Queryable): Promise<string[]> =>
  (
    await many<{ user_id: string }>(
      `select user_id from circle_members
        where circle_id = $1 and revoked_at is null and role in ('owner','member')`,
      [circleId],
      c,
    )
  ).map((r) => r.user_id);

export const coordinator = (circleId: string, c?: Queryable) =>
  one<{ user_id: string; full_name: string; phone_e164: string; started_at: Date }>(
    `select a.user_id, u.full_name, u.phone_e164, a.started_at
       from coordinator_assignments a join users u on u.id = a.user_id
      where a.circle_id = $1 and a.ended_at is null`,
    [circleId],
    c,
  );

/** Marked as the desk by an admin, or holding a live desk membership somewhere. */
export const isDesk = async (userId: string, c?: Queryable): Promise<boolean> =>
  Boolean(await one(
    `select 1 from users u
      where u.id = $1 and u.is_staff and u.disabled_at is null
        and (u.is_desk or exists (select 1 from circle_members m
              where m.user_id = u.id and m.role = 'desk' and m.revoked_at is null))`,
    [userId],
    c,
  ));

export const addMember = (
  m: { circleId: string; userId: string; role: Role; relationship?: string; invitedBy?: string },
  c?: Queryable,
) =>
  query(
    `insert into circle_members (circle_id, user_id, role, relationship, invited_by)
     values ($1,$2,$3,$4,$5)
     on conflict (circle_id, user_id) do update
       set role = excluded.role, relationship = excluded.relationship, revoked_at = null`,
    [m.circleId, m.userId, m.role, m.relationship ?? null, m.invitedBy ?? null],
    c,
  );

export const revokeMember = (circleId: string, userId: string, c?: Queryable) =>
  query(
    'update circle_members set revoked_at = now() where circle_id = $1 and user_id = $2 and revoked_at is null',
    [circleId, userId],
    c,
  );

/** The assignment stays on record; the person's access to the family does not. */
export const clearCoordinator = async (circleId: string, c?: Queryable) => {
  await query('update coordinator_assignments set ended_at = now() where circle_id = $1 and ended_at is null', [circleId], c);
  await query("update circle_members set revoked_at = now() where circle_id = $1 and role = 'coordinator' and revoked_at is null", [circleId], c);
};

export const assignCoordinator = async (circleId: string, userId: string, c?: Queryable) => {
  const now = await coordinator(circleId, c);
  if (now?.user_id === userId) return;
  await clearCoordinator(circleId, c);
  await query('insert into coordinator_assignments (circle_id, user_id) values ($1,$2)', [circleId, userId], c);
  await query(
    `insert into circle_members (circle_id, user_id, role) values ($1,$2,'coordinator')
     on conflict (circle_id, user_id) do update set role = 'coordinator', revoked_at = null`,
    [circleId, userId],
    c,
  );
};

export const createInvite = (
  i: { circleId: string; phone: string; fullName: string; relationship?: string; role: 'member' | 'elder'; invitedBy: string },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into invites (circle_id, phone_e164, full_name, relationship, role, invited_by)
     values ($1,$2,$3,$4,$5,$6) returning id`,
    [i.circleId, i.phone, i.fullName, i.relationship ?? null, i.role, i.invitedBy],
    c,
  );

export const pendingInvitesFor = (phone: string, c?: Queryable) =>
  many<{ id: string; circle_id: string; full_name: string; relationship: string | null; role: 'member' | 'elder'; invited_by: string }>(
    `select id, circle_id, full_name, relationship, role, invited_by
       from invites where phone_e164 = $1 and accepted_at is null and revoked_at is null`,
    [phone],
    c,
  );

export const markInviteAccepted = (id: string, c?: Queryable) =>
  query('update invites set accepted_at = now() where id = $1', [id], c);
