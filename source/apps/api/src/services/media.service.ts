import { storage } from '../providers/storage.js';
import * as feed from '../repos/feed.repo.js';
import * as audit from '../repos/audit.repo.js';

/**
 * Uploads never pass through the API: the staff app asks for a presigned PUT,
 * sends the bytes straight to storage, then confirms. Reads are always through a
 * short-lived signed URL — there is no public bucket, because these are
 * photographs of someone's parent and their prescriptions.
 */
export async function presign(input: {
  circleId: string;
  actorId: string;
  kind: 'photo' | 'video' | 'document';
  mimeType: string;
  bytes: number;
  filename?: string;
}) {
  const presigned = await storage.presignUpload({
    circleId: input.circleId,
    mimeType: input.mimeType,
    filename: input.filename,
  });
  const media = await feed.createMedia({
    circleId: input.circleId,
    kind: input.kind,
    storageKey: presigned.key,
    mimeType: input.mimeType,
    bytes: input.bytes,
    createdBy: input.actorId,
  });
  await audit.record({
    actorId: input.actorId, circleId: input.circleId, action: 'media.presign',
    entity: 'media', entityId: media!.id,
  });
  return { media_id: media!.id, ...presigned };
}

export async function confirm(mediaId: string) {
  await feed.markUploaded(mediaId);
  return { media_id: mediaId, uploaded: true };
}
