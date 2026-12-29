import { query, type Queryable } from '../db/pool.js';

/** Every write lands here with actor, circle and a diff. Reads of documents too. */
export async function record(
  entry: {
    actorId?: string | null;
    circleId?: string | null;
    action: string;
    entity?: string;
    entityId?: string | null;
    diff?: unknown;
  },
  client?: Queryable,
): Promise<void> {
  await query(
    `insert into audit_log (actor_id, circle_id, action, entity, entity_id, diff)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      entry.actorId ?? null,
      entry.circleId ?? null,
      entry.action,
      entry.entity ?? null,
      entry.entityId ?? null,
      entry.diff ? JSON.stringify(entry.diff) : null,
    ],
    client,
  );
}
