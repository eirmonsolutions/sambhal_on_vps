/** Entity-by-id routes and staff scoping: the places a circle check is easy to miss. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';
import { one, query } from '../src/db/pool.js';

let ctx: Ctx;
const t: Record<string, string> = {};
const OUTSIDER = '+919876500099';

beforeAll(async () => {
  ctx = await freshWorld();
  await query("insert into users (phone_e164, full_name, is_staff) values ($1,'Other Coordinator',true)", [OUTSIDER]);
  for (const who of ['owner', 'elder', 'coordinator', 'desk'] as const) t[who] = (await signIn(ctx.app, PHONES[who])).token;
  t.outsider = (await signIn(ctx.app, OUTSIDER)).token;
});
afterAll(closeWorld);

const get = (who: string, path: string) => request(ctx.app).get(path).set(auth(t[who]!));
const post = (who: string, path: string, body: object) => request(ctx.app).post(path).set(auth(t[who]!)).send(body);

describe('the elder device', () => {
  it('cannot reach updates or requests by id', async () => {
    const update = await one<{ id: string }>("select id from updates where kind = 'money' limit 1");
    const req = await one<{ id: string }>('select id from requests limit 1');
    expect((await get('elder', `/updates/${update!.id}`)).status).toBe(403);
    expect((await get('elder', `/requests/${req!.id}`)).status).toBe(403);
    expect((await get('owner', `/updates/${update!.id}`)).status).toBe(200);
  });
});

describe('staff outside the circle', () => {
  it('cannot complete an appointment, and nothing is written', async () => {
    const a = await one<{ id: string }>("select id from appointments where status = 'scheduled' limit 1");
    expect((await post('outsider', `/appointments/${a!.id}/complete`, { summary: 'Overwritten by a stranger' })).status).toBe(403);
    const after = await one<{ status: string; summary: string | null }>('select status, summary from appointments where id = $1', [a!.id]);
    expect(after).toEqual({ status: 'scheduled', summary: null });
  });

  it('cannot act on or list an incident unless they are the desk', async () => {
    const opened = await post('elder', `/circles/${ctx.circleId}/incidents`, { source: 'elder_app' });
    const id = opened.body.incident.id;
    expect((await post('outsider', `/incidents/${id}/events`, { event: 'acknowledged' })).status).toBe(403);
    expect((await get('outsider', '/ops/incidents')).body.incidents).toEqual([]);

    await query("delete from circle_members where role = 'desk'");
    const other = await one<{ id: string }>("insert into care_circles (elder_name, city) values ('Someone Else','Patiala') returning id");
    await query("insert into circle_members (circle_id, user_id, role) values ($1,$2,'desk')", [other!.id, ctx.users.desk]);
    expect((await get('desk', '/ops/incidents')).body.incidents[0].id).toBe(id);
    expect((await get('desk', `/incidents/${id}`)).status).toBe(200);
    expect((await post('desk', `/incidents/${id}/events`, { event: 'acknowledged' })).status).toBe(200);
  });
});

describe('the staff worklist', () => {
  it('lists and creates tasks without exposing amounts', async () => {
    const made = await post('coordinator', `/circles/${ctx.circleId}/tasks`, { area: 'mobility', kind: 'errand', title: 'Collect new spectacles' });
    expect(made.status).toBe(201);
    const list = await get('coordinator', `/circles/${ctx.circleId}/tasks`);
    expect(list.body.items.some((x: any) => x.id === made.body.task.id)).toBe(true);
    expect(list.body.items.every((x: any) => !('amount_inr' in x))).toBe(true);
    expect((await get('owner', `/circles/${ctx.circleId}/tasks`)).status).toBe(403);
  });

  it('books an appointment the family can see', async () => {
    const when = new Date(Date.now() + 86_400_000).toISOString();
    const made = await post('coordinator', `/circles/${ctx.circleId}/appointments`, { kind: 'doctor', title: 'Eye check-up', scheduled_for: when });
    expect(made.status).toBe(201);
    const health = await get('owner', `/circles/${ctx.circleId}/health`);
    expect(health.body.upcoming.some((x: any) => x.id === made.body.appointment.id)).toBe(true);
  });
});

describe('medicines today', () => {
  it('shows every scheduled dose, and one can be logged by its due time', async () => {
    const before = (await get('coordinator', `/circles/${ctx.circleId}/health`)).body.medicines_today;
    expect(before.flatMap((m: any) => m.doses)).toHaveLength(4);
    const last = before[0].doses.at(-1);
    expect((await post('coordinator', `/medications/${before[0].id}/logs`, { due_at: last.due_at, taken: true })).status).toBe(200);
    const after = (await get('coordinator', `/circles/${ctx.circleId}/health`)).body.medicines_today;
    expect(after.flatMap((m: any) => m.doses)).toHaveLength(4);
    expect(after[0].doses.at(-1)).toMatchObject({ logged: true, taken: true });
  });
});

describe('a question for the family', () => {
  it('stays readable on the task and the request after the push is gone', async () => {
    const made = await post('coordinator', `/circles/${ctx.circleId}/tasks`, { area: 'finance', kind: 'bank', title: 'Renew the deposit' });
    const patch = (path: string, body: object) => request(ctx.app).patch(path).set(auth(t.coordinator!)).send(body);
    await patch(`/tasks/${made.body.task.id}`, { status: 'needs_family', note: 'Renew for one year at 7%?' });
    const money = (await get('owner', `/circles/${ctx.circleId}/finance`)).body;
    expect(money.banking.find((x: any) => x.id === made.body.task.id).detail).toBe('Renew for one year at 7%?');

    const req = await one<{ id: string }>('select id from requests limit 1');
    await patch(`/requests/${req!.id}`, { status: 'needs_family', note: 'Tuesday or Thursday?' });
    const list = (await get('owner', `/circles/${ctx.circleId}/requests`)).body.items;
    expect(list.find((x: any) => x.id === req!.id).latest_note).toBe('Tuesday or Thursday?');
  });
});

describe('a visit whose time has passed', () => {
  it('stays on the list until the coordinator writes the summary', async () => {
    const a = await one<{ id: string }>("update appointments set scheduled_for = now() - interval '1 day' where id = (select id from appointments where status = 'scheduled' limit 1) returning id");
    const health = async () => (await get('coordinator', `/circles/${ctx.circleId}/health`)).body;
    const before = await health();
    expect(before.awaiting_summary.map((x: any) => x.id)).toEqual([a!.id]);
    expect(before.upcoming.map((x: any) => x.id)).not.toContain(a!.id);
    expect((await post('coordinator', `/appointments/${a!.id}/complete`, { summary: 'All well, back in a month.' })).status).toBe(200);
    expect((await health()).awaiting_summary).toEqual([]);
  });
});

describe('uploads', () => {
  it('stores and serves a file, and only the circle’s staff may confirm it', async () => {
    const p = await post('coordinator', `/circles/${ctx.circleId}/media/presign`, { kind: 'photo', mime_type: 'image/png', bytes: 4, filename: 'a.png' });
    expect(p.status).toBe(201);
    const u = new URL(p.body.upload_url);
    expect((await request(ctx.app).put(u.pathname + u.search).set('content-type', 'image/png').send(Buffer.from('test'))).status).toBe(201);
    expect((await post('outsider', `/media/${p.body.media_id}/confirm`, {})).status).toBe(403);
    expect((await post('coordinator', `/media/${p.body.media_id}/confirm`, {})).status).toBe(200);
    const doc = await get('owner', `/documents/${p.body.media_id}`);
    const r = new URL(doc.body.document.url);
    const seen = await request(ctx.app).get(r.pathname + r.search);
    expect(seen.status).toBe(200);
    expect(seen.headers['content-security-policy']).toContain('sandbox');
    // someone who may look at a photo must not be able to replace it
    const swap = `/media/local-upload?key=${encodeURIComponent(decodeURIComponent(r.pathname.split('/').pop()!))}&sig=${r.searchParams.get('sig')}&e=${r.searchParams.get('e')}`;
    expect((await request(ctx.app).put(swap).send('x')).status).toBe(422);
    expect((await request(ctx.app).get(r.pathname + r.search.replace('sig=', 'sig=x'))).status).toBe(404);
  });
});
