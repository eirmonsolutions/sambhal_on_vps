import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { mkdir } from 'node:fs/promises';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { config } from '../config.js';

export type Presigned = { key: string; upload_url: string; headers: Record<string, string>; expires_at: string };

export interface StorageProvider {
  presignUpload(input: { circleId: string; mimeType: string; filename?: string }): Promise<Presigned>;
  signedReadUrl(key: string): Promise<string>;
}

const ttlMs = () => config.SIGNED_URL_TTL_MIN * 60_000;

/**
 * This machine's disk: development, and a live site on a single server. Upload and
 * read both go through the API. The folder must survive updates and be backed up;
 * use s3 once there is more than one machine.
 */
class LocalStorage implements StorageProvider {
  async presignUpload({ circleId, mimeType, filename }: { circleId: string; mimeType: string; filename?: string }) {
    const dir = resolve(config.STORAGE_LOCAL_DIR, circleId);
    await mkdir(dir, { recursive: true });
    const key = `${circleId}/${randomUUID()}-${(filename ?? 'file').replace(/[^\w.-]/g, '_')}`;
    const expires = Date.now() + ttlMs();
    return {
      key,
      upload_url: `${config.API_PUBLIC_URL}/media/local-upload?key=${encodeURIComponent(key)}&sig=${sign('write', key, expires)}&e=${expires}`,
      headers: { 'content-type': mimeType },
      expires_at: new Date(expires).toISOString(),
    };
  }

  async signedReadUrl(key: string): Promise<string> {
    const expires = Date.now() + ttlMs();
    return `${config.API_PUBLIC_URL}/media/local/${encodeURIComponent(key)}?sig=${sign('read', key, expires)}&e=${expires}`;
  }
}

/** Any S3-compatible private bucket. The browser talks to it directly, through links that expire. */
class S3Storage implements StorageProvider {
  private readonly client = new S3Client({
    region: config.S3_REGION,
    ...(config.S3_ENDPOINT ? { endpoint: config.S3_ENDPOINT } : {}),
    credentials: { accessKeyId: config.S3_ACCESS_KEY_ID ?? '', secretAccessKey: config.S3_SECRET_ACCESS_KEY ?? '' },
    // otherwise the link demands a checksum the browser does not send
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });

  async presignUpload({ circleId, mimeType, filename }: { circleId: string; mimeType: string; filename?: string }) {
    const key = `${circleId}/${randomUUID()}-${(filename ?? 'file').replace(/[^\w.-]/g, '_')}`;
    const upload_url = await getSignedUrl(
      this.client, new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: key, ContentType: mimeType }),
      { expiresIn: ttlMs() / 1000, signableHeaders: new Set(['content-type', 'host']) },
    );
    return { key, upload_url, headers: { 'content-type': mimeType }, expires_at: new Date(Date.now() + ttlMs()).toISOString() };
  }

  signedReadUrl(key: string): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: config.S3_BUCKET, Key: key }), { expiresIn: ttlMs() / 1000 });
  }
}

/** Where the browser must be allowed to send and load photos. */
export function storageOrigin(): string[] {
  // One address stores for all three apps, so two of them load photos from a neighbour.
  if (config.STORAGE_PROVIDER !== 's3') return [new URL(config.API_PUBLIC_URL).origin];
  const u = new URL(config.S3_ENDPOINT ?? `https://s3.${config.S3_REGION}.amazonaws.com`);
  return [u.origin, `${u.protocol}//${config.S3_BUCKET}.${u.host}`];
}

/** A link to look at a photo must not also work as a link to replace it. */
export type LinkUse = 'read' | 'write';

export function sign(use: LinkUse, key: string, expiresMs: number): string {
  return createHmac('sha256', config.JWT_SECRET).update(`${use}|${key}|${expiresMs}`).digest('base64url');
}

export function verifySignature(use: LinkUse, key: string, sig: string, expiresMs: number): boolean {
  if (!Number.isFinite(expiresMs) || expiresMs < Date.now()) return false;
  const want = Buffer.from(sign(use, key, expiresMs));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const storage: StorageProvider = config.STORAGE_PROVIDER === 's3' ? new S3Storage() : new LocalStorage();
