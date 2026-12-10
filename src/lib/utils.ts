import { env } from '../env';

export function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** An address on the public website */
export const webUrl = (p = '') => `${env.WEB_URL}${p}`;
/** An address in the staff dashboard */
export const adminUrl = (p = '') => `${env.ADMIN_URL}${p}`;
