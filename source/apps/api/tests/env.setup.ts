/**
 * Loads the repo .env (if present), then forces the test profile so the suite can
 * never touch a development or production database by accident.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ??= 'test-secret-test-secret';
process.env.OTP_ECHO_IN_RESPONSE = 'true';
process.env.RUN_JOBS_IN_PROCESS = 'false';
process.env.DATABASE_URL ??= 'postgres://sambhal@127.0.0.1:5433/sambhal_dev';
process.env.TEST_DATABASE_URL ??= 'postgres://sambhal@127.0.0.1:5433/sambhal_test';
