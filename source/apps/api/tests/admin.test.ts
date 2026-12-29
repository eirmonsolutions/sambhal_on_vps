/** The admin panel: who gets in, and what each change does to people's access. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';
import { one, query } from '../src/db/pool.js';

let ctx: Ctx;
const t: Record<string, string> = {};

beforeAll(async () => {
  ctx = await freshWorld();
  for (const who of ['admin', 'owner', 'member', 'elder', 'coordinator', 'desk'] as const) t[who] = (await signIn(ctx.app, PHONES[who])).token;
});
afterAll(closeWorld);

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
const as = (who: string, method: Method, path: string, body?: object) => request(ctx.app)[method](path).set(auth(t[who]!)).send(body);
const newFamily = (over: object = {}) => ({
  elder: { full_name: 'Surjit Kaur', city: 'Jalandhar', dob: '1950-02-28' },
  owner: { full_name: 'Aman Gill', phone_e164: '+447700900111', relationship: 'son', timezone: 'Europe/London' },
  ...over,
});

describe('who gets in', () => {
  it('refuses everyone but admins, on every route', async () => {
    const id = ctx.circleId;
    const routes: [Method, string][] = [
      ['get', '/admin/overview'], ['get', '/admin/families'], ['post', '/admin/families'], ['get', `/admin/families/${id}`],
      ['patch', `/admin/families/${id}`], ['put', `/admin/families/${id}/coordinator`], ['post', `/admin/families/${id}/members`],
      ['delete', `/admin/families/${id}/members/${ctx.users.gurpreet}`], ['get', '/admin/staff'], ['post', '/admin/staff'],
      ['patch', `/admin/staff/${ctx.users.navjot}`], ['get', '/admin/requests'], ['get', '/admin/incidents'], ['get', '/admin/activity'], ['get', '/admin/plans'],
    ];
    for (const [method, path] of routes) {
      expect((await request(ctx.app)[method](path)).status, `${method} ${path} signed out`).toBe(401);
      for (const who of ['owner', 'elder', 'coordinator', 'desk']) expect((await as(who, method, path, {})).status, `${method} ${path} as ${who}`).toBe(403);
    }
  });

  it('stops an admin on the very next request once the flag is gone', async () => {
    await query('update users set is_admin = false where id = $1', [ctx.users.admin]);
    expect((await as('admin', 'get', '/admin/overview')).status).toBe(403);
    await query('update users set is_admin = true where id = $1', [ctx.users.admin]);
    expect((await as('admin', 'get', '/admin/overview')).status).toBe(200);
  });

  it('does not open family routes to an admin', async () => {
    expect((await as('admin', 'get', `/circles/${ctx.circleId}/home`)).status).toBe(403);
  });
});

describe('families', () => {
  it('creates one that the family can sign in to', async () => {
    const made = await as('admin', 'post', '/admin/families', newFamily({ coordinator_id: ctx.users.navjot, plan_code: 'connect', billing_ccy: 'GBP' }));
    expect(made.status).toBe(201);
    const s = await signIn(ctx.app, '+447700900111');
    expect(s.circles).toMatchObject([{ id: made.body.id, role: 'owner' }]);
    expect((await request(ctx.app).get(`/circles/${made.body.id}/home`).set(auth(s.token))).status).toBe(200);
    expect((await as('coordinator', 'get', '/ops/my-circles')).body.circles).toHaveLength(2);
    const seen = (await as('admin', 'get', `/admin/families/${made.body.id}`)).body;
    expect(seen.family).toMatchObject({ elder_name: 'Surjit Kaur', elder_dob: '1950-02-28', coordinator_name: 'Navjot Kaur', plan_name: 'Connect', billing_ccy: 'GBP' });
    expect(seen.people).toHaveLength(1);
  });

  it('refuses bad details and leaves nothing half made', async () => {
    const count = async () => (await one<{ n: number }>('select (select count(*) from care_circles) + (select count(*) from users) as n'))!.n;
    const before = await count();
    const elder = { full_name: 'Test Parent', city: 'Moga' };
    const owner = { full_name: 'New Person', phone_e164: '+447700900222' };
    expect((await as('admin', 'post', '/admin/families', { elder, owner: { ...owner, phone_e164: '07700900222' } })).status).toBe(422);
    expect((await as('admin', 'post', '/admin/families', { elder: { ...elder, dob: '1950-02-30' }, owner })).status).toBe(422);
    expect((await as('admin', 'post', '/admin/families', { elder, owner: { ...owner, timezone: 'Mars/Base' } })).status).toBe(422);
    expect((await as('admin', 'post', '/admin/families', { elder: { ...elder, phone_e164: owner.phone_e164 }, owner })).status).toBe(422);
    expect((await as('admin', 'post', '/admin/families', { elder: { ...elder, phone_e164: PHONES.coordinator }, owner })).status).toBe(409);
    expect((await as('admin', 'post', '/admin/families', { elder, owner, coordinator_id: ctx.users.simran })).status).toBe(422);
    expect(await count()).toBe(before);
  });

  it('lets one person look after two parents, without renaming them', async () => {
    const made = await as('admin', 'post', '/admin/families', newFamily({ owner: { full_name: 'Typo Name', phone_e164: PHONES.owner } }));
    expect(made.status).toBe(201);
    expect((await as('admin', 'get', `/admin/families/${made.body.id}`)).body.family.owner_name).toBe('Simran Kaur');
  });

  it('adds and removes members, but never the owner', async () => {
    const path = `/admin/families/${ctx.circleId}/members`;
    const person = { full_name: 'Harpreet Singh', phone_e164: '+14165550199', relationship: 'nephew' };
    expect((await as('admin', 'post', path, person)).status).toBe(201);
    expect((await as('admin', 'post', path, person)).status).toBe(409);
    expect((await as('admin', 'post', path, { ...person, phone_e164: '+14165550198', role: 'elder' })).status).toBe(409);
    const s = await signIn(ctx.app, person.phone_e164);
    const home = () => request(ctx.app).get(`/circles/${ctx.circleId}/home`).set(auth(s.token));
    expect((await home()).status).toBe(200);
    expect((await as('admin', 'delete', `${path}/${s.userId}`)).status).toBe(200);
    expect((await home()).status).toBe(403);
    expect((await as('admin', 'delete', `${path}/${ctx.users.simran}`)).status).toBe(409);
  });

  it('changes details and plan, keeping the old plan on record', async () => {
    const path = `/admin/families/${ctx.circleId}`;
    expect((await as('admin', 'patch', path, { city: 'Amritsar', plan_code: 'total' })).status).toBe(200);
    expect((await as('admin', 'get', path)).body.family).toMatchObject({ city: 'Amritsar', plan_code: 'total', billing_ccy: 'AUD' });
    const subs = await one<{ n: number }>('select count(*) as n from subscriptions where circle_id = $1', [ctx.circleId]);
    expect(subs!.n).toBe(2);
  });

  it('will not end care during a live emergency', async () => {
    const opened = await as('elder', 'post', `/circles/${ctx.circleId}/incidents`, { source: 'elder_app' });
    const path = `/admin/families/${ctx.circleId}`;
    expect((await as('admin', 'get', '/admin/overview')).body.incidents).toHaveLength(1);
    expect((await as('admin', 'patch', path, { status: 'ended' })).status).toBe(409);
    await as('desk', 'post', `/incidents/${opened.body.incident.id}/events`, { event: 'resolved', detail: 'All well' });
    expect((await as('admin', 'patch', path, { status: 'ended' })).status).toBe(200);
    expect((await as('coordinator', 'get', '/ops/my-circles')).body.circles.some((c: any) => c.id === ctx.circleId)).toBe(false);
    await as('admin', 'patch', path, { status: 'active' });
  });

  it('answers 404 for a made-up or malformed id', async () => {
    expect((await as('admin', 'get', '/admin/families/00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await as('admin', 'get', '/admin/families/nonsense')).status).toBe(404);
  });
});

describe('coordinators', () => {
  it('moves access from the old coordinator to the new one', async () => {
    const made = await as('admin', 'post', '/admin/staff', { full_name: 'Ravi Sharma', phone_e164: '+919876500055' });
    expect(made.status).toBe(201);
    t.ravi = (await signIn(ctx.app, '+919876500055')).token;
    const health = (who: string) => as(who, 'get', `/circles/${ctx.circleId}/health`);
    expect((await health('ravi')).status).toBe(403);
    expect((await health('coordinator')).status).toBe(200);
    expect((await as('admin', 'put', `/admin/families/${ctx.circleId}/coordinator`, { user_id: made.body.id })).status).toBe(200);
    expect((await health('ravi')).status).toBe(200);
    expect((await health('coordinator')).status).toBe(403);
    const seen = (await as('admin', 'get', `/admin/families/${ctx.circleId}`)).body;
    expect(seen.coordinators.map((c: any) => c.full_name)).toEqual(['Ravi Sharma', 'Navjot Kaur']);
    expect((await as('admin', 'put', `/admin/families/${ctx.circleId}/coordinator`, { user_id: null })).status).toBe(200);
    expect((await health('ravi')).status).toBe(403);
    expect((await as('admin', 'get', '/admin/overview')).body.unassigned.some((f: any) => f.id === ctx.circleId)).toBe(true);
    await as('admin', 'put', `/admin/families/${ctx.circleId}/coordinator`, { user_id: made.body.id });
  });
});

describe('staff', () => {
  it('refuses numbers already in use', async () => {
    expect((await as('admin', 'post', '/admin/staff', { full_name: 'Someone', phone_e164: PHONES.owner })).status).toBe(409);
    expect((await as('admin', 'post', '/admin/staff', { full_name: 'Someone', phone_e164: PHONES.desk })).status).toBe(409);
  });

  it('turns the desk role on and off', async () => {
    const isDesk = async () => (await as('ravi', 'get', '/ops/incidents')).body.is_desk;
    const ravi = (await one<{ id: string }>("select id from users where full_name = 'Ravi Sharma'"))!.id;
    expect(await isDesk()).toBe(false);
    await as('admin', 'patch', `/admin/staff/${ravi}`, { is_desk: true });
    expect(await isDesk()).toBe(true);
    await as('admin', 'patch', `/admin/staff/${ravi}`, { is_desk: false });
    expect(await isDesk()).toBe(false);
  });

  it('closes an account only once its families are handed over', async () => {
    const ravi = (await one<{ id: string }>("select id from users where full_name = 'Ravi Sharma'"))!.id;
    const blocked = await as('admin', 'patch', `/admin/staff/${ravi}`, { disabled: true });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toContain('Harbans Singh');
    await as('admin', 'put', `/admin/families/${ctx.circleId}/coordinator`, { user_id: ctx.users.navjot });
    const s = await signIn(ctx.app, '+919876500055');
    expect((await as('admin', 'patch', `/admin/staff/${ravi}`, { disabled: true })).status).toBe(200);
    const again = await request(ctx.app).post('/auth/refresh').send({ refresh_token: s.refresh });
    expect(again.status).toBe(401);
    await expect(signIn(ctx.app, '+919876500055')).rejects.toThrow();
  });

  it('never lets an admin lock themselves out', async () => {
    const me = `/admin/staff/${ctx.users.admin}`;
    expect((await as('admin', 'patch', me, { is_admin: false })).status).toBe(409);
    expect((await as('admin', 'patch', me, { disabled: true })).status).toBe(409);
  });
});

describe('the activity log', () => {
  it('records views of a family as well as changes', async () => {
    const actions = (await as('admin', 'get', '/admin/activity')).body.items.map((x: any) => x.action);
    expect(actions).toEqual(expect.arrayContaining(['admin.family.view', 'coordinator.assign', 'admin.staff.update']));
  });
});
