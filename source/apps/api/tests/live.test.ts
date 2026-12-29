/** What changes on the live site: codes from the office, and three apps behind one address. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.hoisted(() => { process.env.SMS_PROVIDER = 'office'; });
import { auth, closeWorld, freshWorld, PHONES, type Ctx } from './helpers.js';
import { one } from '../src/db/pool.js';
import { officeCode } from '../src/services/auth.service.js';
import { createSite } from '../src/web.js';

let ctx: Ctx;
let admin: string;
const verify = (phone_e164: string, code: string) =>
  request(ctx.app).post('/auth/verify').send({ phone_e164, code, device: { id: `d-${phone_e164}`, platform: 'web' } });
const issue = (token: string, phone_e164: string) => request(ctx.app).post('/admin/sign-in-codes').set(auth(token)).send({ phone_e164 });

beforeAll(async () => {
  ctx = await freshWorld();
  admin = (await verify(PHONES.admin, (await officeCode(PHONES.admin)).code)).body.access_token;
});
afterAll(closeWorld);

describe('sign-in codes from the office', () => {
  it('never hands out or replaces a code when someone asks at the sign-in page', async () => {
    const made = await issue(admin, PHONES.owner);
    expect(made.status).toBe(201);
    const asked = await request(ctx.app).post('/auth/request-code').send({ phone_e164: PHONES.owner });
    expect(asked.status).toBe(202);
    expect(asked.body).toMatchObject({ status: 'ask_office' });
    expect(JSON.stringify(asked.body)).not.toMatch(/\b\d{6}\b/);
    expect((await verify(PHONES.owner, made.body.code)).status).toBe(200);
    expect((await verify(PHONES.owner, made.body.code)).status).toBe(422);
  });

  it('is for admins only', async () => {
    const staff = (await verify(PHONES.coordinator, (await issue(admin, PHONES.coordinator)).body.code)).body.access_token;
    expect((await issue(staff, PHONES.owner)).status).toBe(403);
    expect((await request(ctx.app).post('/admin/sign-in-codes').send({ phone_e164: PHONES.owner })).status).toBe(401);
  });

  it('refuses unknown numbers, and logs who made a code without the code', async () => {
    expect((await issue(admin, '+447700900999')).status).toBe(422);
    const { code } = (await issue(admin, PHONES.member)).body;
    const row = await one<{ actor_id: string; diff: object }>("select actor_id, diff from audit_log where action = 'admin.sign_in_code' order by id desc limit 1");
    expect(row!.actor_id).toBe(ctx.users.admin);
    expect(JSON.stringify(row!.diff)).not.toContain(code);
  });
});

describe('one address per app', () => {
  it('serves the right app, its screens, and the API', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sambhal-web-'));
    for (const name of ['family', 'staff', 'admin']) {
      mkdirSync(join(dir, name));
      writeFileSync(join(dir, name, 'index.html'), `<p>${name}</p>`);
    }
    const site = createSite(ctx.app, dir);
    const page = (host: string, path = '/') => request(site).get(path).set('host', host);
    expect((await page('family.sambhal.app')).text).toContain('family');
    expect((await page('staff.sambhal.app')).text).toContain('staff');
    expect((await page('ADMIN.sambhal.app', '/families/new')).text).toContain('admin');
    expect((await page('adminx.sambhal.app')).text).toContain('family');
    expect((await page('family.sambhal.app', '/_expo/missing.js')).status).toBe(404);
    expect((await page('family.sambhal.app', '/..%2fadmin/index.html')).text).not.toContain('admin');
    expect((await page('family.sambhal.app', '/api/health')).body.ok).toBe(true);
    expect((await page('family.sambhal.app', '/health')).body.ok).toBe(true);
    expect((await page('admin.sambhal.app', '/api/admin/overview')).status).toBe(401);
  });
});
