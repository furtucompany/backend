import { randomBytes } from 'node:crypto';
import { DeleteObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env } from '../env';

/**
 * S3-compatible object storage: AletCloud's bucket in production, RustFS locally. Photos are uploaded
 * through the API (so the real file type can be checked) and served straight from the bucket's public URL.
 */
export const s3 = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
});

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/** Checks the real file signature, not just the browser-supplied type */
export function sniffImage(buf: Uint8Array): string | null {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (b.subarray(4, 12).toString() === 'ftypavif') return 'image/avif';
  return null;
}

const publicBase = () => env.S3_PUBLIC_URL.replace(/\/+$/, '');

/** Stores one photo and returns its public URL. Throws with a message fit for staff. */
export async function saveImage(file: File): Promise<string> {
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Image must be 8 MB or smaller.');
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniffImage(buf);
  if (!type) throw new Error('Upload a JPEG, PNG, WebP or AVIF image.');
  const key = `uploads/${Date.now().toString(36)}-${randomBytes(6).toString('hex')}.${IMAGE_TYPES[type]}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      Body: buf,
      ContentType: type,
      // file names are unique per upload, so they can be cached forever
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );
  return `${publicBase()}/${key}`;
}

/** Deletes an uploaded photo by its public URL. Ignores anything that isn't in our bucket. */
export async function deleteImage(url: string): Promise<void> {
  const base = `${publicBase()}/`;
  if (!url.startsWith(base)) return;
  await s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: url.slice(base.length) }));
}

export async function storageReachable(): Promise<boolean> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
    return true;
  } catch {
    return false;
  }
}
