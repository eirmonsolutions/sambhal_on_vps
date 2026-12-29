import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { resetSchema } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { pool } from '../src/db/pool.js';
import { resetRateLimits } from '../src/middleware/rateLimit.js';

export const PHONES = {
  owner: '+61400111222',
  member: '+14155550133',
  elder: '+919876500001',
  coordinator: '+919876500002',
  desk: '+916239007595',
  admin: '+919876500003',
  stranger: '+919999900000',
} as const;

export type Ctx = {
  app: Express;
  circleId: string;
  users: Record<string, string>;
};

/** Rebuild the schema and seed the demo circle. Called once per test file. */
export async function freshWorld(): Promise<Ctx> {
  await resetSchema();
  resetRateLimits();
  const { circleId, users } = await seed();
  return { app: createApp(), circleId, users };
}

export async function closeWorld(): Promise<void> {
  await pool.end();
}

export async function signIn(app: Express, phone: string) {
  const asked = await request(app).post('/auth/request-code').send({ phone_e164: phone });
  if (asked.status !== 202) throw new Error(`request-code failed: ${asked.status} ${JSON.stringify(asked.body)}`);
  const code = asked.body.dev_code as string;

  const verified = await request(app).post('/auth/verify').send({
    phone_e164: phone,
    code,
    device: { id: `test-${phone}`, platform: 'ios' },
  });
  if (verified.status !== 200) throw new Error(`verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);

  return {
    token: verified.body.access_token as string,
    refresh: verified.body.refresh_token as string,
    userId: verified.body.user.id as string,
    circles: verified.body.circles as { id: string; role: string }[],
  };
}

export const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
