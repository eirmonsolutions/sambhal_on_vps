/**
 * The role boundaries are the product, not a nicety: the elder's phone must not
 * be a way into the family's money, and a removed sibling must lose access now.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { auth, closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';

let ctx: Ctx;
const tokens: Record<string, string> = {};

beforeAll(async () => {
  ctx = await freshWorld();
  for (const [name, phone] of Object.entries(PHONES)) {
    if (name === 'stranger') continue;
    tokens[name] = (await signIn(ctx.app, phone)).token;
  }
});
afterAll(closeWorld);

const as = (who: string, path: string) => request(ctx.app).get(path).set(auth(tokens[who]!));

describe('what the elder device can reach', () => {
  it('opens the two elder screens', async () => {
    expect((await as('elder', `/circles/${ctx.circleId}/elder-home`)).status).toBe(200);
    const day = await as('elder', `/circles/${ctx.circleId}/elder-day`);
    expect(day.status).toBe(200);
    expect(day.body.items.length).toBeGreaterThan(0);
  });

  it('is refused money, reports, the plan and the family feed', async () => {
    for (const path of ['finance', 'subscription', 'reports/latest', 'home', 'care-summary']) {
      const res = await as('elder', `/circles/${ctx.circleId}/${path}`);
      expect(res.status, `GET ${path}`).toBe(403);
      expect(res.body.error.code).toBe('role_forbidden');
      expect(res.body.error.message).toMatch(/for the family/);
    }
  });

  it('can still raise the alarm', async () => {
    const res = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/incidents`)
      .set(auth(tokens.elder!))
      .send({ source: 'elder_app' });
    expect(res.status).toBe(201);
  });
});

describe('what staff can reach', () => {
  it('lets a coordinator read the care screens they write to', async () => {
    expect((await as('coordinator', `/circles/${ctx.circleId}/health`)).status).toBe(200);
    expect((await as('coordinator', `/circles/${ctx.circleId}/updates`)).status).toBe(200);
  });

  it('keeps staff out of the family’s money and billing', async () => {
    for (const path of ['finance', 'subscription']) {
      const res = await as('coordinator', `/circles/${ctx.circleId}/${path}`);
      expect(res.status, `GET ${path}`).toBe(403);
      expect(res.body.error.message).toMatch(/Staff accounts/);
    }
  });

  it('refuses staff endpoints to a family member', async () => {
    const res = await request(ctx.app).get('/ops/my-circles').set(auth(tokens.owner!));
    expect(res.status).toBe(403);
  });
});

describe('owner and member', () => {
  it('lets only the owner invite', async () => {
    const payload = { phone_e164: '+919811111111', full_name: 'Test Person', role: 'member' as const };
    const asMember = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/invites`).set(auth(tokens.member!)).send(payload);
    expect(asMember.status).toBe(403);
    expect(asMember.body.error.message).toMatch(/account owner/);

    const asOwner = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/invites`).set(auth(tokens.owner!)).send(payload);
    expect(asOwner.status).toBe(201);
  });

  it('hides other members’ phone numbers from a non-owner', async () => {
    const ownerView = await as('owner', `/circles/${ctx.circleId}/members`);
    const memberView = await as('member', `/circles/${ctx.circleId}/members`);
    expect(ownerView.body.members[0].phone).toBeTruthy();
    expect(memberView.body.members[0].phone).toBeUndefined();
  });

  it('cuts access off the moment a member is removed, not when their token expires', async () => {
    const memberId = (await signIn(ctx.app, PHONES.member)).userId;
    const stillValid = (await signIn(ctx.app, PHONES.member)).token;
    expect((await request(ctx.app).get(`/circles/${ctx.circleId}/home`).set(auth(stillValid))).status).toBe(200);

    const removed = await request(ctx.app)
      .delete(`/circles/${ctx.circleId}/members/${memberId}`)
      .set(auth(tokens.owner!));
    expect(removed.status).toBe(200);

    const after = await request(ctx.app).get(`/circles/${ctx.circleId}/home`).set(auth(stillValid));
    expect(after.status).toBe(403);
    expect(after.body.error.code).toBe('not_a_member');
  });

  it('will not let the owner remove themselves', async () => {
    const ownerId = (await signIn(ctx.app, PHONES.owner)).userId;
    const res = await request(ctx.app)
      .delete(`/circles/${ctx.circleId}/members/${ownerId}`).set(auth(tokens.owner!));
    expect(res.status).toBe(422);
  });

  it('refuses a circle the caller has nothing to do with', async () => {
    const res = await request(ctx.app)
      .get('/circles/00000000-0000-0000-0000-000000000000/home')
      .set(auth(tokens.owner!));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('not_a_member');
  });
});
