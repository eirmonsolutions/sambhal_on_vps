import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { closeWorld, freshWorld, PHONES, signIn, type Ctx } from './helpers.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';

let ctx: Ctx;
beforeAll(async () => { ctx = await freshWorld(); });
afterAll(closeWorld);

describe('sign-in', () => {
  it('answers the same way for a number it does not know', async () => {
    resetRateLimits();
    const known = await request(ctx.app).post('/auth/request-code').send({ phone_e164: PHONES.owner });
    const unknown = await request(ctx.app).post('/auth/request-code').send({ phone_e164: PHONES.stranger });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(Object.keys(unknown.body).sort()).toEqual(Object.keys(known.body).sort());
  });

  it('rejects a malformed number before it reaches the gateway', async () => {
    const res = await request(ctx.app).post('/auth/request-code').send({ phone_e164: '0400111222' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('invalid');
    expect(res.body.error.fields[0].path).toBe('phone_e164');
  });

  it('issues a session with the circles the person belongs to', async () => {
    resetRateLimits();
    const session = await signIn(ctx.app, PHONES.owner);
    expect(session.token).toBeTruthy();
    expect(session.circles).toHaveLength(1);
    expect(session.circles[0]!.role).toBe('owner');
  });

  it('refuses the wrong code and counts the attempt', async () => {
    resetRateLimits();
    await request(ctx.app).post('/auth/request-code').send({ phone_e164: PHONES.member });
    const res = await request(ctx.app).post('/auth/verify').send({
      phone_e164: PHONES.member, code: '000000', device: { id: 'test-device', platform: 'android' },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/attempts left/);
  });

  it('will not let an unknown number in without an invite', async () => {
    resetRateLimits();
    const asked = await request(ctx.app).post('/auth/request-code').send({ phone_e164: PHONES.stranger });
    const res = await request(ctx.app).post('/auth/verify').send({
      phone_e164: PHONES.stranger, code: asked.body.dev_code, device: { id: 'stranger-device', platform: 'web' },
    });
    expect(res.status).toBe(401);
  });

  it('rotates the refresh token and burns the old one', async () => {
    resetRateLimits();
    const session = await signIn(ctx.app, PHONES.owner);
    const first = await request(ctx.app).post('/auth/refresh').send({ refresh_token: session.refresh });
    expect(first.status).toBe(200);
    expect(first.body.refresh_token).not.toBe(session.refresh);

    const replay = await request(ctx.app).post('/auth/refresh').send({ refresh_token: session.refresh });
    expect(replay.status).toBe(401);
  });

  it('turns an invite into membership on first sign-in', async () => {
    resetRateLimits();
    const owner = await signIn(ctx.app, PHONES.owner);
    const invited = await request(ctx.app)
      .post(`/circles/${ctx.circleId}/invites`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ phone_e164: '+919812345678', full_name: 'Baljit Kaur', relationship: 'niece', role: 'member' });
    expect(invited.status).toBe(201);

    const session = await signIn(ctx.app, '+919812345678');
    expect(session.circles).toHaveLength(1);
    expect(session.circles[0]!.role).toBe('member');
  });

  it('refuses a request with no token at all', async () => {
    const res = await request(ctx.app).get(`/circles/${ctx.circleId}/home`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });
});
