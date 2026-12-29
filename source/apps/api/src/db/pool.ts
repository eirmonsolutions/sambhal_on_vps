import pg from 'pg';
import { config } from '../config.js';
import { logger } from '../logger.js';

// numeric comes back as a string by default so big values survive the trip.
// Our money and weight columns are small enough that a number is honest.
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
// int8 (counts from aggregates)
pg.types.setTypeParser(20, (v) => (v === null ? null : Number(v)));

// A DATE is a calendar day, not an instant. As a JS Date it would shift with the
// server's timezone and put a report in the wrong month, so it stays 'YYYY-MM-DD'.
pg.types.setTypeParser(1082, (v) => v);
pg.defaults.parseInputDatesAsUTC = true;

/** An sslmode in the address would override the checks below, so it is taken off. */
function connection() {
  if (!config.DATABASE_SSL || config.isTest) return { connectionString: config.databaseUrl };
  const url = new URL(config.databaseUrl);
  url.searchParams.delete('sslmode');
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true, ...(config.DATABASE_CA_CERT ? { ca: config.DATABASE_CA_CERT } : {}) } };
}

export const pool = new pg.Pool({
  ...connection(),
  max: config.isTest ? 4 : 10,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (err) => logger.error({ err }, 'idle postgres client error'));

export type Queryable = Pick<pg.PoolClient, 'query'>;

export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
  client?: Queryable,
): Promise<pg.QueryResult<T>> {
  return (client ?? pool).query<T>(text, params as any[]);
}

export async function one<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
  client?: Queryable,
): Promise<T | null> {
  const r = await query<T>(text, params, client);
  return r.rows[0] ?? null;
}

export async function many<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
  client?: Queryable,
): Promise<T[]> {
  const r = await query<T>(text, params, client);
  return r.rows;
}

/** Run a unit of work in one transaction. Rolls back on any throw. */
export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const out = await fn(client);
    await client.query('commit');
    return out;
  } catch (err) {
    await client.query('rollback').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
