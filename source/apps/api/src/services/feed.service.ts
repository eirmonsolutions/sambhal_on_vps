import type { UpdateKind } from '@sambhal/types';
import { tx } from '../db/pool.js';
import * as feed from '../repos/feed.repo.js';
import * as audit from '../repos/audit.repo.js';
import { storage } from '../providers/storage.js';
import { notFound } from '../lib/errors.js';
import { notifyFamily } from './notify.service.js';
import type { Cursor } from '../lib/http.js';

export const presentUpdate = (u: feed.UpdateRow) => ({
  id: u.id,
  kind: u.kind,
  title: u.title,
  body: u.body,
  occurred_at: u.occurred_at,
  author: u.author_name,
  corrects: u.corrects,
  entity: u.entity ? { type: u.entity, id: u.entity_id } : null,
});

export async function list(p: { circleId: string; kinds?: UpdateKind[]; cursor: Cursor | null; limit: number }) {
  const rows = await feed.listUpdates(p);
  const media = rows.length ? await feed.mediaForUpdates(rows.map((r) => r.id)) : [];
  const byUpdate = new Map<string, { id: string; kind: string; url: string; caption: string | null }[]>();

  for (const m of media) {
    const url = await storage.signedReadUrl(m.storage_key);
    const list = byUpdate.get(m.update_id) ?? [];
    list.push({ id: m.id, kind: m.kind, url, caption: m.caption });
    byUpdate.set(m.update_id, list);
  }

  const items = rows.map((r) => ({ ...presentUpdate(r), media: byUpdate.get(r.id) ?? [] }));
  const last = rows[rows.length - 1];
  return {
    items,
    next_cursor: rows.length === p.limit && last
      ? { at: last.occurred_at.toISOString(), id: last.id }
      : null,
  };
}

export async function getOne(circleId: string, updateId: string) {
  const row = await feed.getUpdate(updateId);
  if (!row || row.circle_id !== circleId) throw notFound('That update');
  const media = await feed.mediaForUpdates([row.id]);
  const withUrls = await Promise.all(
    media.map(async (m) => ({
      id: m.id, kind: m.kind, caption: m.caption, url: await storage.signedReadUrl(m.storage_key),
    })),
  );
  return { ...presentUpdate(row), media: withUrls };
}

/** Coordinator write. Corrections append a new entry and mark the old one. */
export async function create(input: {
  circleId: string;
  authorId: string;
  kind: UpdateKind;
  title: string;
  body?: string;
  occurredAt?: Date;
  mediaIds?: string[];
  correctsUpdateId?: string;
  entity?: { type: string; id: string };
}) {
  const created = await tx(async (client) => {
    const row = await feed.createUpdate(
      {
        circleId: input.circleId,
        kind: input.kind,
        title: input.title,
        body: input.body ?? null,
        occurredAt: input.occurredAt,
        entity: input.entity?.type,
        entityId: input.entity?.id,
        corrects: input.correctsUpdateId,
        createdBy: input.authorId,
      },
      client,
    );
    if (!row) throw new Error('update insert returned nothing');
    if (input.mediaIds?.length) await feed.attachMedia(row.id, input.mediaIds, client);
    if (input.correctsUpdateId) await feed.supersede(input.correctsUpdateId, row.id, client);
    await audit.record(
      { actorId: input.authorId, circleId: input.circleId, action: 'update.create', entity: 'update', entityId: row.id, diff: { kind: input.kind } },
      client,
    );
    return row;
  });

  const category = input.kind === 'photo' ? 'photos'
    : input.kind === 'money' ? 'money'
    : input.kind === 'doctor' ? 'health'
    : 'visits';

  await notifyFamily({
    circleId: input.circleId,
    category,
    title: input.title,
    body: input.body?.slice(0, 140) ?? 'Tap to read the update.',
    link: `sambhal://updates/${created.id}`,
    exceptUserId: input.authorId,
  });

  return { id: created.id, occurred_at: created.occurred_at };
}
