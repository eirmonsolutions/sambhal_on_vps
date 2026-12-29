import { many, one, query, type Queryable } from '../db/pool.js';
import type { Cursor } from '../lib/http.js';
import type { UpdateKind } from '@sambhal/types';

export type UpdateRow = {
  id: string;
  circle_id: string;
  kind: UpdateKind;
  title: string;
  body: string | null;
  occurred_at: Date;
  entity: string | null;
  entity_id: string | null;
  corrects: string | null;
  superseded_by: string | null;
  author_name: string;
  created_by: string;
};

const SELECT = `
  select u.id, u.circle_id, u.kind, u.title, u.body, u.occurred_at, u.entity, u.entity_id,
         u.corrects, u.superseded_by, u.created_by, a.full_name as author_name
    from updates u join users a on a.id = u.created_by`;

export async function listUpdates(
  p: { circleId: string; kinds?: UpdateKind[]; cursor?: Cursor | null; limit: number },
  c?: Queryable,
): Promise<UpdateRow[]> {
  const params: unknown[] = [p.circleId, p.limit];
  let where = 'where u.circle_id = $1 and u.superseded_by is null';
  if (p.kinds?.length) {
    params.push(p.kinds);
    where += ` and u.kind = any($${params.length}::text[])`;
  }
  if (p.cursor) {
    params.push(p.cursor.at, p.cursor.id);
    where += ` and (u.occurred_at, u.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
  }
  return many<UpdateRow>(`${SELECT} ${where} order by u.occurred_at desc, u.id desc limit $2`, params, c);
}

export const getUpdate = (id: string, c?: Queryable) =>
  one<UpdateRow>(`${SELECT} where u.id = $1`, [id], c);

export const createUpdate = (
  u: {
    circleId: string;
    kind: UpdateKind;
    title: string;
    body?: string | null;
    occurredAt?: Date;
    entity?: string;
    entityId?: string;
    corrects?: string;
    createdBy: string;
  },
  c?: Queryable,
) =>
  one<{ id: string; occurred_at: Date }>(
    `insert into updates (circle_id, kind, title, body, occurred_at, entity, entity_id, corrects, created_by)
     values ($1,$2,$3,$4,coalesce($5, now()),$6,$7,$8,$9)
     returning id, occurred_at`,
    [u.circleId, u.kind, u.title, u.body ?? null, u.occurredAt ?? null, u.entity ?? null, u.entityId ?? null, u.corrects ?? null, u.createdBy],
    c,
  );

export const supersede = (originalId: string, byId: string, c?: Queryable) =>
  query('update updates set superseded_by = $2 where id = $1', [originalId, byId], c);

export const attachMedia = (updateId: string, mediaIds: string[], c?: Queryable) =>
  query(
    `insert into update_media (update_id, media_id, position)
     select $1, m, ord - 1 from unnest($2::uuid[]) with ordinality as t(m, ord)
     on conflict do nothing`,
    [updateId, mediaIds],
    c,
  );

export const mediaForUpdates = (updateIds: string[], c?: Queryable) =>
  many<{ update_id: string; id: string; kind: string; storage_key: string; mime_type: string; caption: string | null }>(
    `select um.update_id, m.id, m.kind, m.storage_key, m.mime_type, m.caption
       from update_media um join media m on m.id = um.media_id
      where um.update_id = any($1::uuid[]) order by um.position`,
    [updateIds],
    c,
  );

/* --------------------------------------------------------------- media */

export const createMedia = (
  m: { circleId: string; kind: string; storageKey: string; mimeType: string; bytes: number; caption?: string; createdBy: string },
  c?: Queryable,
) =>
  one<{ id: string }>(
    `insert into media (circle_id, kind, storage_key, mime_type, bytes, caption, created_by)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [m.circleId, m.kind, m.storageKey, m.mimeType, m.bytes, m.caption ?? null, m.createdBy],
    c,
  );

export const markUploaded = (id: string, c?: Queryable) =>
  query('update media set uploaded = true where id = $1', [id], c);

export const getMedia = (id: string, c?: Queryable) =>
  one<{ id: string; circle_id: string; kind: string; storage_key: string; mime_type: string; bytes: number; caption: string | null; created_at: Date }>(
    'select * from media where id = $1',
    [id],
    c,
  );

/* ------------------------------------------------------------- messages */

export async function listMessages(
  p: { circleId: string; cursor?: Cursor | null; limit: number },
  c?: Queryable,
) {
  const params: unknown[] = [p.circleId, p.limit];
  let where = 'where m.circle_id = $1';
  if (p.cursor) {
    params.push(p.cursor.at, p.cursor.id);
    where += ` and (m.sent_at, m.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`;
  }
  return many<{ id: string; sender_id: string; sender_name: string; body: string | null; media_id: string | null; sent_at: Date }>(
    `select m.id, m.sender_id, u.full_name as sender_name, m.body, m.media_id, m.sent_at
       from messages m join users u on u.id = m.sender_id
       ${where} order by m.sent_at desc, m.id desc limit $2`,
    params,
    c,
  );
}

export const createMessage = (
  m: { circleId: string; senderId: string; body?: string; mediaId?: string },
  c?: Queryable,
) =>
  one<{ id: string; sent_at: Date }>(
    'insert into messages (circle_id, sender_id, body, media_id) values ($1,$2,$3,$4) returning id, sent_at',
    [m.circleId, m.senderId, m.body ?? null, m.mediaId ?? null],
    c,
  );

export const unreadCount = (circleId: string, userId: string, c?: Queryable) =>
  one<{ count: number }>(
    `select count(*)::int as count from messages
      where circle_id = $1 and sender_id <> $2 and not (read_by ? ($2)::text)`,
    [circleId, userId],
    c,
  );

export const markThreadRead = (circleId: string, userId: string, c?: Queryable) =>
  query(
    `update messages set read_by = read_by || jsonb_build_object($2::text, now())
      where circle_id = $1 and sender_id <> $2 and not (read_by ? ($2)::text)`,
    [circleId, userId],
    c,
  );
