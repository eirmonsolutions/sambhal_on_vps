import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';

let ctx: Ctx;
let token: string;

beforeAll(async () => {
  ctx = await freshWorld();
  token = (await signIn(ctx.app, PHONES.owner)).token;
});
afterAll(closeWorld);

const get = (path: string) => request(ctx.app).get(path).set(auth(token));

describe('the family screens', () => {
  it('composes Home in one round trip', async () => {
    const res = await get(`/circles/${ctx.circleId}/home`);
    expect(res.status).toBe(200);

    const b = res.body;
    expect(b.server_time).toBeTruthy();
    expect(b.circle.elder_name).toBe('Harbans Singh');
    expect(b.circle.age).toBeGreaterThan(70);
    // Both clocks, always — a time with no zone is the classic support call.
    expect(b.circle.timezone).toBe('Asia/Kolkata');
    expect(b.viewer.timezone).toBe('Australia/Melbourne');
    expect(b.coordinator.name).toBe('Navjot Kaur');
    expect(b.updates.length).toBeGreaterThan(0);
    expect(b.incident).toBeNull();
    expect(b.today.medicines.due).toBeGreaterThan(0);
  });

  it('pages the update feed and filters by kind', async () => {
    const first = await get(`/circles/${ctx.circleId}/updates?limit=3`);
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(3);
    expect(first.body.next_cursor).toBeTruthy();

    const second = await get(`/circles/${ctx.circleId}/updates?limit=3&cursor=${first.body.next_cursor}`);
    const firstIds = first.body.items.map((i: any) => i.id);
    const secondIds = second.body.items.map((i: any) => i.id);
    expect(secondIds.some((id: string) => firstIds.includes(id))).toBe(false);

    const money = await get(`/circles/${ctx.circleId}/updates?kind=money`);
    expect(money.body.items.every((i: any) => i.kind === 'money')).toBe(true);
  });

  it('gives every service area a status line', async () => {
    const res = await get(`/circles/${ctx.circleId}/care-summary`);
    expect(res.body.areas).toHaveLength(6);
    const finance = res.body.areas.find((a: any) => a.area === 'finance');
    expect(finance.open).toBeGreaterThan(0);
    expect(finance.needs_family).toBeGreaterThan(0);
  });

  it('shows health with the escort named, not just the appointment', async () => {
    const res = await get(`/circles/${ctx.circleId}/health`);
    expect(res.body.upcoming.length).toBeGreaterThan(0);
    expect(res.body.upcoming[0].escort).toBe('Navjot Kaur');
    expect(res.body.medicines_today.length).toBe(3);
    expect(res.body.last_visit.summary).toMatch(/BP 128\/82/);
    expect(res.body.vitals.systolic).toBe(126);
  });

  it('groups money the way the screen reads it', async () => {
    const res = await get(`/circles/${ctx.circleId}/finance`);
    expect(res.body.bills.length).toBeGreaterThan(2);
    expect(res.body.banking.some((t: any) => t.status === 'needs_family')).toBe(true);
    expect(res.body.policies[0].insurer).toBe('Star Health');
    expect(res.body.scam_reports).toHaveLength(1);
  });

  it('returns the safety audit with its findings', async () => {
    const res = await get(`/circles/${ctx.circleId}/safety`);
    expect(res.body.audit.score).toBe(8);
    expect(res.body.history).toHaveLength(2);
    expect(res.body.devices).toHaveLength(4);
  });

  it('shows the emergency screen before anything has happened', async () => {
    const res = await get(`/circles/${ctx.circleId}/emergency`);
    expect(res.body.open_incident).toBeNull();
    expect(res.body.what_happens).toHaveLength(5);
    expect(res.body.tieups).toHaveLength(2);
    expect(res.body.contacts[0].name).toBe('Navjot Kaur');
  });

  it('returns the plan with all four tiers and the promises', async () => {
    const res = await get(`/circles/${ctx.circleId}/subscription`);
    expect(res.body.current.plan_code).toBe('care_plus');
    expect(res.body.current.billing_ccy).toBe('AUD');
    expect(res.body.plans).toHaveLength(4);
    expect(res.body.promises).toContain('No lock-in contract');
  });

  it('reads last month’s published report', async () => {
    const months = await get(`/circles/${ctx.circleId}/reports`);
    const published = months.body.months.find((m: any) => m.published_at);
    const month = String(published.month).slice(0, 7);

    const res = await get(`/circles/${ctx.circleId}/reports/${month}`);
    expect(res.body.published_at).toBeTruthy();
    expect(res.body.narrative).toMatch(/steady month/);
    expect(res.body.recommendations.length).toBe(3);
  });

  it('computes live stats for a month with no report yet', async () => {
    const res = await get(`/circles/${ctx.circleId}/reports/latest`);
    expect(res.body.published_at).toBeNull();
    expect(res.body.stats.calls).toBeGreaterThanOrEqual(1);
    expect(res.body.stats.doses_due).toBeGreaterThan(0);
  });

  it('offers call slots in the viewer’s zone and never at 3am in Ludhiana', async () => {
    const res = await get(`/circles/${ctx.circleId}/call-slots`);
    expect(res.body.timezone).toBe('Australia/Melbourne');
    expect(res.body.slots.length).toBeGreaterThan(0);
    for (const slot of res.body.slots) {
      const m = slot.circle_local.match(/(\d+):\d+\s?(am|pm)/i)!;
      const hour = Number(m[1]);
      const pm = m[2].toLowerCase() === 'pm';
      const h24 = pm ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
      expect(h24).toBeGreaterThanOrEqual(8);
      expect(h24).toBeLessThanOrEqual(21);
    }
  });

  it('raises a request and returns a tracker the screen can draw', async () => {
    const res = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/requests`)
      .set(auth(token))
      .send({ category: 'repair', body: 'The kitchen tap is dripping again.', urgency: 'normal' });
    expect(res.status).toBe(201);
    expect(res.body.request.status).toBe('received');
    expect(res.body.request.tracker.map((t: any) => t.step)).toEqual(['received', 'assigned', 'in_progress', 'done']);
    expect(res.body.request.tracker[0].reached).toBe(true);
    expect(res.body.request.tracker[1].reached).toBe(false);
  });

  it('replays an offline write instead of creating a second one', async () => {
    const body = { category: 'errand' as const, body: 'Please collect his new spectacles.', urgency: 'normal' as const };
    const key = 'offline-key-0001';

    const first = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/requests`).set(auth(token)).set('Idempotency-Key', key).send(body);
    const replay = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/requests`).set(auth(token)).set('Idempotency-Key', key).send(body);

    expect(first.status).toBe(201);
    expect(replay.headers['idempotent-replay']).toBe('true');
    expect(replay.body.request.id).toBe(first.body.request.id);

    const all = await get(`/circles/${ctx.circleId}/requests?include=all`);
    const matching = all.body.items.filter((i: any) => i.body === body.body);
    expect(matching).toHaveLength(1);
  });

  it('marks the coordinator thread read when the family opens it', async () => {
    const before = await get('/me');
    const circle = before.body.circles.find((c: any) => c.id === ctx.circleId);
    expect(circle.unread_messages).toBeGreaterThan(0);

    await get(`/circles/${ctx.circleId}/thread`);

    const after = await get('/me');
    expect(after.body.circles.find((c: any) => c.id === ctx.circleId).unread_messages).toBe(0);
  });
});
