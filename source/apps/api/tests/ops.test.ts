/** What the coordinator app writes, and how it reaches the family. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';
import { many } from '../src/db/pool.js';

let ctx: Ctx;
let coordinator: string;
let owner: string;

beforeAll(async () => {
  ctx = await freshWorld();
  coordinator = (await signIn(ctx.app, PHONES.coordinator)).token;
  owner = (await signIn(ctx.app, PHONES.owner)).token;
});
afterAll(closeWorld);

describe('the coordinator queue', () => {
  it('lists their circles with the work outstanding in each', async () => {
    const res = await request(ctx.app).get('/ops/my-circles').set(auth(coordinator));
    expect(res.status).toBe(200);
    const circle = res.body.circles.find((c: any) => c.id === ctx.circleId);
    expect(circle.elder_name).toBe('Harbans Singh');
    expect(circle.open_tasks).toBeGreaterThan(0);
    expect(circle.needs_family).toBeGreaterThan(0);
    expect(circle.open_requests).toBeGreaterThan(0);
  });
});

describe('logging a visit', () => {
  it('appears at the top of the family feed', async () => {
    const posted = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/updates`)
      .set(auth(coordinator))
      .send({ kind: 'visit', title: 'Companion visit', body: 'Tea, the newspaper and a slow walk to the corner.' });
    expect(posted.status).toBe(201);

    const feed = await request(ctx.app).get(`/circles/${ctx.circleId}/updates?limit=1`).set(auth(owner));
    expect(feed.body.items[0].id).toBe(posted.body.update.id);
    expect(feed.body.items[0].author).toBe('Navjot Kaur');
  });

  it('keeps the original when a correction is posted', async () => {
    const original = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/updates`).set(auth(coordinator))
      .send({ kind: 'call', title: 'Check-in call', body: 'Ten minutes.' });

    const correction = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/updates`).set(auth(coordinator))
      .send({
        kind: 'call', title: 'Check-in call', body: 'Twenty minutes, not ten.',
        corrects_update_id: original.body.update.id,
      });
    expect(correction.status).toBe(201);

    const feed = await request(ctx.app).get(`/circles/${ctx.circleId}/updates?kind=call`).set(auth(owner));
    const ids = feed.body.items.map((i: any) => i.id);
    expect(ids).toContain(correction.body.update.id);
    expect(ids).not.toContain(original.body.update.id);

    // The original is still on the record, just no longer in the feed.
    const rows = await many('select id, superseded_by from updates where id = $1', [original.body.update.id]);
    expect(rows[0].superseded_by).toBe(correction.body.update.id);
  });

  it('refuses a visit summary that says nothing', async () => {
    const appts = await request(ctx.app).get(`/circles/${ctx.circleId}/health`).set(auth(owner));
    const id = appts.body.upcoming[0].id;
    const res = await request(ctx.app)
      .post(`/appointments/${id}/complete`).set(auth(coordinator)).send({ summary: 'ok' });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/what the family actually reads/);
  });

  it('writes a doctor entry when an appointment is completed', async () => {
    const appts = await request(ctx.app).get(`/circles/${ctx.circleId}/health`).set(auth(owner));
    const appointment = appts.body.upcoming[0];
    const res = await request(ctx.app)
      .post(`/appointments/${appointment.id}/complete`)
      .set(auth(coordinator))
      .send({ summary: 'BP 126/80, no change to medication. He walked in on his own.' });
    expect(res.status).toBe(200);

    const feed = await request(ctx.app).get(`/circles/${ctx.circleId}/updates?kind=doctor`).set(auth(owner));
    expect(feed.body.items[0].body).toMatch(/126\/80/);
  });
});

describe('tasks and approvals', () => {
  it('moves a task to done and tells the family what happened', async () => {
    const finance = await request(ctx.app).get(`/circles/${ctx.circleId}/finance`).set(auth(owner));
    const task = finance.body.bills.find((t: any) => t.status !== 'done');

    const res = await request(ctx.app)
      .patch(`/tasks/${task.id}`).set(auth(coordinator))
      .send({ status: 'done', note: 'Paid at the counter; receipt filed.' });
    expect(res.status).toBe(200);
    expect(res.body.task.status).toBe('done');
    expect(res.body.task.completed_at).toBeTruthy();

    const feed = await request(ctx.app).get(`/circles/${ctx.circleId}/updates?kind=money`).set(auth(owner));
    expect(feed.body.items[0].body).toMatch(/receipt filed/);
  });

  it('lets the family approve what is waiting on them — and nobody else', async () => {
    const finance = await request(ctx.app).get(`/circles/${ctx.circleId}/finance`).set(auth(owner));
    const waiting = finance.body.banking.find((t: any) => t.status === 'needs_family');

    const byStaff = await request(ctx.app).post(`/tasks/${waiting.id}/approve`).set(auth(coordinator));
    expect(byStaff.status).toBe(403);

    const byFamily = await request(ctx.app).post(`/tasks/${waiting.id}/approve`).set(auth(owner));
    expect(byFamily.status).toBe(200);
    expect(byFamily.body.task.status).toBe('in_progress');

    const again = await request(ctx.app).post(`/tasks/${waiting.id}/approve`).set(auth(owner));
    expect(again.status).toBe(422);
  });
});

describe('requests', () => {
  it('moves a request along and the tracker follows', async () => {
    const list = await request(ctx.app).get(`/circles/${ctx.circleId}/requests`).set(auth(owner));
    const id = list.body.items[0].id;

    const moved = await request(ctx.app)
      .patch(`/requests/${id}`).set(auth(coordinator))
      .send({ status: 'in_progress', note: 'Clinic has given us Thursday at 11.' });
    expect(moved.status).toBe(200);
    expect(moved.body.request.tracker[2].reached).toBe(true);
    expect(moved.body.request.tracker[3].reached).toBe(false);

    const detail = await request(ctx.app).get(`/requests/${id}`).set(auth(owner));
    expect(detail.body.events.at(-1).note).toMatch(/Thursday at 11/);
  });
});

describe('the monthly report', () => {
  it('drafts from what actually happened, then publishes once', async () => {
    const month = new Date().toISOString().slice(0, 7);

    const draft = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/reports`).set(auth(coordinator)).send({ month });
    expect(draft.status).toBe(201);
    expect(draft.body.stats.calls).toBeGreaterThan(0);

    // Not visible to the family until it is published.
    const beforePublish = await request(ctx.app)
      .get(`/circles/${ctx.circleId}/reports/${month}`).set(auth(owner));
    expect(beforePublish.body.published_at).toBeNull();
    expect(beforePublish.body.narrative).toBeNull();

    const published = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/reports/${month}/publish`).set(auth(coordinator))
      .send({
        narrative: 'A steady month. He is eating on time and the evening walk has become a habit.',
        recommendations: ['Approve the raised toilet seat'],
      });
    expect(published.status).toBe(200);

    const afterPublish = await request(ctx.app)
      .get(`/circles/${ctx.circleId}/reports/${month}`).set(auth(owner));
    expect(afterPublish.body.published_at).toBeTruthy();
    expect(afterPublish.body.narrative).toMatch(/steady month/);

    const twice = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/reports/${month}/publish`).set(auth(coordinator))
      .send({ narrative: 'Trying to publish a second time over the first.', recommendations: [] });
    expect(twice.status).toBe(403);
  });
});
