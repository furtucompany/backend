import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../env';

// Secrets kept in the database (the SMTP password, two-step login secrets) are encrypted with a key
// derived from SESSION_SECRET, so a copy of the database alone does not reveal them.
// Changing SESSION_SECRET means such secrets must be entered again.
const key = () => createHash('sha256').update(`furtu-settings:${env.SESSION_SECRET}`).digest();

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`;
}

export function unseal(sealed: string | undefined): string {
  if (!sealed?.startsWith('v1:')) return '';
  try {
    const raw = Buffer.from(sealed.slice(3), 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
