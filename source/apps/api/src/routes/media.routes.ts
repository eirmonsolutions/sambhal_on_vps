import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PresignUploadBody } from '@sambhal/types';
import { config } from '../config.js';
import { handler, ok, parse } from '../lib/http.js';
import { assertMember, requireAuth, requireCircle } from '../middleware/auth.js';
import { badRequest, notFound } from '../lib/errors.js';
import { verifySignature } from '../providers/storage.js';
import * as mediaSvc from '../services/media.service.js';
import * as feed from '../repos/feed.repo.js';

export const mediaRoutes = Router();

/** Staff ask for a presigned PUT; the bytes never pass through the API. */
mediaRoutes.post(
  '/circles/:circleId/media/presign',
  requireAuth,
  requireCircle('coordinator', 'desk'),
  handler(async (req, res) => {
    const body = parse(PresignUploadBody, req.body);
    ok(res, await mediaSvc.presign({
      circleId: req.circle!.id,
      actorId: req.actor!.id,
      kind: body.kind,
      mimeType: body.mime_type,
      bytes: body.bytes,
      filename: body.filename,
    }), 201);
  }),
);

mediaRoutes.post(
  '/media/:id/confirm',
  requireAuth,
  handler(async (req, res) => {
    const media = await feed.getMedia(req.params.id!);
    if (!media) throw notFound('That upload');
    await assertMember(req.actor!.id, media.circle_id, ['coordinator', 'desk']);
    ok(res, await mediaSvc.confirm(media.id));
  }),
);

/* ------------------------------------------------------------------------
   Disk transport, for STORAGE_PROVIDER=local: development, and a live site on
   one server. Both routes check the signature in the link rather than the
   session, because that is how presigned URLs work.
   ------------------------------------------------------------------------ */

const MAX_UPLOAD = 100 * 1024 * 1024; // the most PresignUploadBody allows

mediaRoutes.put(
  '/media/local-upload',
  handler(async (req, res) => {
    if (config.STORAGE_PROVIDER !== 'local') throw notFound('That route');
    const key = String(req.query.key ?? '');
    if (!verifySignature('write', key, String(req.query.sig ?? ''), Number(req.query.e))) {
      throw badRequest('That upload link is not valid any more.');
    }
    const path = safeLocalPath(key);
    await mkdir(dirname(path), { recursive: true });
    // Written beside the real name first, so a dropped connection never leaves half a photo.
    const part = `${path}.${randomUUID()}.part`;
    let bytes = 0;
    const limit = new Transform({
      transform(chunk, _enc, done) {
        bytes += chunk.length;
        done(bytes > MAX_UPLOAD ? badRequest('That file is too large.') : null, chunk);
      },
    });
    try {
      await pipeline(req, limit, createWriteStream(part));
      await rename(part, path);
    } catch (e) {
      await rm(part, { force: true });
      throw e;
    }
    ok(res, { stored: true }, 201);
  }),
);

mediaRoutes.get(
  '/media/local/:key',
  handler(async (req, res) => {
    if (config.STORAGE_PROVIDER !== 'local') throw notFound('That route');
    const key = decodeURIComponent(req.params.key!);
    if (!verifySignature('read', key, String(req.query.sig ?? ''), Number(req.query.e))) {
      throw notFound('That link has expired');
    }
    const path = safeLocalPath(key);
    await stat(path).catch(() => { throw notFound('That file'); });
    // Shown as a picture or saved as a file, never run as a page on the site's own address.
    // (Browsers refuse to open a PDF under these rules, and a PDF cannot run as a page.)
    if (!/\.pdf$/i.test(path)) res.setHeader('content-security-policy', "default-src 'none'; sandbox");
    res.setHeader('cache-control', 'private, max-age=900');
    res.sendFile(path);
  }),
);

/** Keep a crafted key from walking out of the uploads directory. */
function safeLocalPath(key: string): string {
  const root = resolve(config.STORAGE_LOCAL_DIR);
  const path = resolve(root, key);
  if (!path.startsWith(root + sep)) throw badRequest('Bad key.');
  return path;
}
