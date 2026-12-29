/**
 * Prepares the private photo bucket: creates it if needed, and lets only the staff
 * site upload to it from a browser. Safe to run again. Reads the S3_* settings.
 *
 *   node apps/api/scripts/setup-photos.mjs https://staff.sambhal.app
 */
import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, S3Client } from '@aws-sdk/client-s3';

const { S3_BUCKET: Bucket, S3_REGION: region = 'ap-south-1', S3_ENDPOINT: endpoint, S3_ACCESS_KEY_ID: accessKeyId, S3_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
const origins = process.argv.slice(2);
if (!Bucket || !accessKeyId || !secretAccessKey || !origins.length || origins.some((o) => !/^https?:\/\/[^/]+$/.test(o))) {
  console.error('Set S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY, and pass the staff site address, like https://staff.sambhal.app');
  process.exit(1);
}
const s3 = new S3Client({ region, credentials: { accessKeyId, secretAccessKey }, requestChecksumCalculation: 'WHEN_REQUIRED', ...(endpoint ? { endpoint } : {}) });
try { await s3.send(new HeadBucketCommand({ Bucket })); console.log(`${Bucket} already exists.`); } catch (e) {
  if (e.$metadata?.httpStatusCode !== 404) throw e;
  await s3.send(new CreateBucketCommand({ Bucket }));
  console.log(`Created ${Bucket}.`);
}
await s3.send(new PutBucketCorsCommand({
  Bucket,
  CORSConfiguration: { CORSRules: [{ AllowedOrigins: origins, AllowedMethods: ['PUT'], AllowedHeaders: ['content-type'], MaxAgeSeconds: 3600 }] },
}));
console.log(`Photo uploads allowed from ${origins.join(', ')}.`);
