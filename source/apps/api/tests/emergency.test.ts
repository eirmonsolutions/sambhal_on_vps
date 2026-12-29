/**
 * The path the whole product is bought for. If anything in this file is wrong,
 * nothing else in the API matters.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';
import { escalateIncidents } from '../src/jobs/index.js';
import { query } from '../src/db/pool.js';

let ctx: Ctx;
let elder: string;
let owner: string;
let desk: string;

beforeAll(async () => {
  ctx = await freshWorld();
  elder = (await signIn(ctx.app, PHONES.elder)).token;
  owner = (await signIn(ctx.app, PHONES.owner)).token;
  desk = (await signIn(ctx.app, PHONES.desk)).token;
});
afterAll(closeWorld);

const openIncident = (token: string, source: string) =>
  request(ctx.app).post(`/circles/${ctx.circleId}/incidents`).set(auth(token)).send({ source });

describe('opening an alarm', () => {
  it('opens on one press from the elder app and tells the family', async () => {
    const res = await openIncident(elder, 'elder_app');
    expect(res.status).toBe(201);
    expect(res.body.incident.status).toBe('open');
    expect(res.body.helpline).toBe('+916239007595');

    const detail = await request(ctx.app).get(`/incidents/${res.body.incident.id}`).set(auth(owner));
    const events = detail.body.timeline.map((e: any) => e.event);
    expect(events).toContain('opened');
    expect(events).toContain('family_notified');
  });

  it('joins the live one instead of starting a rival', async () => {
    const second = await openIncident(owner, 'family_app');
    expect(second.status).toBe(200);
    expect(second.body.joined_existing).toBe(true);

    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    expect(screen.body.open_incident).not.toBeNull();
    expect(screen.body.history.filter((i: any) => i.status === 'open')).toHaveLength(1);
  });

  it('shows the live incident on Home so it cannot be missed', async () => {
    const home = await request(ctx.app).get(`/circles/${ctx.circleId}/home`).set(auth(owner));
    expect(home.body.circle.status).toBe('incident');
    expect(home.body.incident.status).toBe('open');
  });
});

describe('the desk working an incident', () => {
  it('walks it through acknowledged → dispatched → reached → admitted → resolved', async () => {
    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    const id = screen.body.open_incident.id;

    for (const [event, expected] of [
      ['acknowledged', 'open'], ['dispatched', 'open'], ['reached', 'on_site'], ['admitted', 'hospital'],
    ] as const) {
      const res = await request(ctx.app)
        .post(`/incidents/${id}/events`).set(auth(desk)).send({ event, detail: `step: ${event}` });
      expect(res.status, event).toBe(200);
      expect(res.body.incident.status, event).toBe(expected);
    }

    const resolved = await request(ctx.app)
      .post(`/incidents/${id}/events`).set(auth(desk))
      .send({ event: 'resolved', detail: 'Acidity, not cardiac. Home by 2am.' });
    expect(resolved.body.incident.status).toBe('resolved');
    expect(resolved.body.incident.outcome).toMatch(/not cardiac/);
    expect(resolved.body.timeline.length).toBeGreaterThanOrEqual(6);
  });

  it('frees the circle to raise a new alarm once the last one is closed', async () => {
    const res = await openIncident(elder, 'elder_app');
    expect(res.status).toBe(201);
    expect(res.body.joined_existing).toBe(false);
  });

  it('refuses a family member trying to write desk events', async () => {
    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    const res = await request(ctx.app)
      .post(`/incidents/${screen.body.open_incident.id}/events`)
      .set(auth(owner)).send({ event: 'resolved' });
    expect(res.status).toBe(403);
  });
});

describe('escalation when nobody picks up', () => {
  it('escalates to a supervisor, then falls back to SMS, and only once each', async () => {
    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    const id = screen.body.open_incident.id;

    // Pretend the alarm has been sitting unanswered for four minutes.
    await query("update incidents set opened_at = now() - interval '4 minutes' where id = $1", [id]);

    const first = await escalateIncidents();
    expect(first.handled).toBe(2); // supervisor + sms

    const second = await escalateIncidents();
    expect(second.handled).toBe(0); // never twice for the same incident

    const detail = await request(ctx.app).get(`/incidents/${id}`).set(auth(owner));
    const escalations = detail.body.timeline.filter((e: any) => e.event === 'escalated');
    expect(escalations).toHaveLength(2);
    expect(escalations[0].detail).toMatch(/supervisor/);
    expect(escalations[1].detail).toMatch(/sms/);
  });

  it('leaves an acknowledged incident alone', async () => {
    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    const id = screen.body.open_incident.id;
    await request(ctx.app).post(`/incidents/${id}/events`).set(auth(desk)).send({ event: 'acknowledged' });
    await query("update incidents set opened_at = now() - interval '10 minutes' where id = $1", [id]);

    const result = await escalateIncidents();
    expect(result.handled).toBe(0);
  });

  it('records a mistaken press as cancelled, not as an emergency that happened', async () => {
    const screen = await request(ctx.app).get(`/circles/${ctx.circleId}/emergency`).set(auth(owner));
    const id = screen.body.open_incident.id;
    const res = await request(ctx.app)
      .post(`/incidents/${id}/events`).set(auth(desk))
      .send({ event: 'cancelled', detail: 'He pressed it by mistake while dusting.' });
    expect(res.body.incident.status).toBe('cancelled');

    const home = await request(ctx.app).get(`/circles/${ctx.circleId}/home`).set(auth(owner));
    expect(home.body.incident).toBeNull();
    expect(home.body.circle.status).toBe('well');
  });
});
