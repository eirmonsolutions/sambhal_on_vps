/**
 * Forward-only migration runner.
 *
 * Reads apps/api/migrations/*.sql in filename order, applies anything not yet
 * recorded, each inside its own transaction. No down-migrations by design: in a
 * product that keeps health records, rolling the schema backwards loses data.
 */
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { pool } from './pool.js';

const here = dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = join(here, '../../migrations');

export async function migrate(dir = MIGRATIONS_DIR): Promise<string[]> {
  await pool.query(`
    create table if not exists schema_migrations (
      filename   text primary key,
      checksum   text not null,
      applied_at timestamptz not null default now()
    )`);

  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const { rows } = await pool.query<{ filename: string; checksum: string }>(
    'select filename, checksum from schema_migrations',
  );
  const applied = new Map(rows.map((r) => [r.filename, r.checksum]));
  const ran: string[] = [];

  for (const file of files) {
    const sql = await readFile(join(dir, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex').slice(0, 16);
    const seen = applied.get(file);

    if (seen) {
      if (seen !== checksum) {
        throw new Error(
          `Migration ${file} changed after it was applied. Migrations are immutable — add a new file instead.`,
        );
      }
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('insert into schema_migrations (filename, checksum) values ($1, $2)', [file, checksum]);
      await client.query('commit');
      ran.push(file);
    } catch (err) {
      await client.query('rollback').catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }
  return ran;
}

/** Drop everything and rebuild. Tests only — refuses to run against production. */
export async function resetSchema(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('resetSchema is not available in production');
  await pool.query('drop schema public cascade; create schema public;');
  await migrate();
}

const invokedDirectly = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (invokedDirectly) {
  migrate()
    .then((ran) => {
      console.log(ran.length ? `applied ${ran.length} migration(s):\n  ${ran.join('\n  ')}` : 'schema is up to date');
      return pool.end();
    })
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
}
