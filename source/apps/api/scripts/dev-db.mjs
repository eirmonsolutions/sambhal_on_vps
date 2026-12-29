/**
 * Postgres 16 for local work, no Docker needed: `npm run db`, leave it running.
 * Data lives in apps/api/var/pg (git-ignored). Matches DATABASE_URL in .env.example.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const databaseDir = fileURLToPath(new URL('../var/pg', import.meta.url));
const db = new EmbeddedPostgres({
  databaseDir,
  user: 'sambhal',
  password: 'sambhal',
  port: Number(process.env.PGPORT ?? 5432),
  persistent: true,
  // UTF-8 explicitly: Windows would otherwise pick a code page that cannot hold Punjabi.
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: () => undefined,
});

const fresh = !existsSync(`${databaseDir}/PG_VERSION`);
if (fresh) await db.initialise();
await db.start();
if (fresh) for (const name of ['sambhal_dev', 'sambhal_test']) await db.createDatabase(name);
console.log('postgres ready on 127.0.0.1 — ctrl-c to stop');

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => db.stop().finally(() => process.exit(0)));
