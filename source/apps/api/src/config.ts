import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// The repo-root .env, for local work. Variables already set in the environment win,
// and tests load their own profile in tests/env.setup.ts.
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (process.env.NODE_ENV !== 'test' && existsSync(envFile)) process.loadEnvFile(envFile);

const bool = (d: boolean) =>
  z.preprocess((v) => (v === undefined ? d : v === true || v === 'true' || v === '1'), z.boolean());

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  LOG_LEVEL: z.string().default('info'),
  API_PUBLIC_URL: z.string().default('http://localhost:4000'),

  DATABASE_URL: z.string(),
  /** The database's own certificate authority, when the host gives you one. */
  DATABASE_CA_CERT: z.string().optional(),
  DATABASE_SSL: bool(process.env.NODE_ENV === 'production'),
  TEST_DATABASE_URL: z.string().optional(),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().default(60),
  OTP_TTL_MIN: z.coerce.number().int().default(10),
  OFFICE_CODE_TTL_MIN: z.coerce.number().int().default(30),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().default(5),
  OTP_LOCKOUT_MIN: z.coerce.number().int().default(15),
  OTP_ECHO_IN_RESPONSE: bool(false),

  SMS_PROVIDER: z.enum(['console', 'office', 'msg91']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  PUSH_PROVIDER: z.enum(['console', 'fcm']).default('console'),
  FCM_SERVICE_ACCOUNT_JSON: z.string().optional(),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./var/uploads'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default('ap-south-1'),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  SIGNED_URL_TTL_MIN: z.coerce.number().int().default(15),

  INCIDENT_ACK_ESCALATE_SEC: z.coerce.number().int().default(90),
  INCIDENT_SMS_FALLBACK_SEC: z.coerce.number().int().default(180),
  RUN_JOBS_IN_PROCESS: bool(false),

  /** Folder holding the built web apps; set it to serve them alongside the API. */
  WEB_DIR: z.string().optional(),
  /** Header the host puts the visitor's address in, when it sits behind several proxies. */
  CLIENT_IP_HEADER: z.string().toLowerCase().optional(),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  // Fail at boot with something a human can act on, not a stack trace.
  throw new Error(`Environment is not usable:\n${lines.join('\n')}\n\nCopy .env.example to .env and fill it in.`);
}

const env = parsed.data;

// Settings that are fine on a laptop and dangerous with real families' records.
if (env.NODE_ENV === 'production') {
  const wrong = [
    env.OTP_ECHO_IN_RESPONSE && 'OTP_ECHO_IN_RESPONSE must be off: it shows sign-in codes to anyone',
    env.SMS_PROVIDER === 'console' && 'SMS_PROVIDER cannot be console: it writes sign-in codes to the log. Use office or msg91',
    env.STORAGE_PROVIDER === 'local' && !(process.env.STORAGE_LOCAL_DIR?.startsWith('/') && env.API_PUBLIC_URL.startsWith('https://'))
      && 'STORAGE_PROVIDER=local needs STORAGE_LOCAL_DIR set to a full path on a permanent, backed-up disk, and an https API_PUBLIC_URL',
    env.STORAGE_PROVIDER === 's3' && !(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)
      && 'S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are all needed',
    (env.JWT_SECRET.length < 32 || env.JWT_SECRET.startsWith('change-me')) && 'JWT_SECRET must be 32 or more random characters',
  ].filter(Boolean);
  if (wrong.length) throw new Error(`Not safe to run in production:\n  ${wrong.join('\n  ')}`);
}

export const config = {
  ...env,
  isTest: env.NODE_ENV === 'test',
  isProd: env.NODE_ENV === 'production',
  databaseUrl: env.NODE_ENV === 'test' ? (env.TEST_DATABASE_URL ?? env.DATABASE_URL) : env.DATABASE_URL,
};

export type Config = typeof config;
