// Records errors for the admin's System page, and optionally pings a webhook the first time an
// error is seen. Never throws: reporting an error must not cause another.
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { env } from '../env';
import { log } from './logger';

export type ErrorReport = { source: 'server' | 'browser'; message: string; detail?: string; path?: string };

// /admin/enquiries/12 → /admin/enquiries/:id, so repeats group together; query strings dropped
export const normalisePath = (p = '') => p.split('?')[0].replace(/\/\d+(?=\/|$)/g, '/:id').slice(0, 200);

export async function recordError(r: ErrorReport) {
  try {
    const message = (r.message || 'Unknown error').slice(0, 500);
    const path = normalisePath(r.path);
    const fingerprint = createHash('sha256').update(`${r.source}|${message}|${path}`).digest('hex').slice(0, 40);
    const [row] = await db
      .insert(schema.errorLog)
      .values({ source: r.source, message, detail: (r.detail || '').slice(0, 4000), path, fingerprint })
      .onConflictDoUpdate({
        target: schema.errorLog.fingerprint,
        set: { count: sql`${schema.errorLog.count} + 1`, lastAt: sql`now()` },
      })
      .returning({ count: schema.errorLog.count });
    log.error('reported error', { source: r.source, message, path, count: row?.count });
    // only server errors ping: browser reports are unauthenticated, so anyone could send them
    if (env.ERROR_WEBHOOK_URL && r.source === 'server' && row?.count === 1) {
      await fetch(env.ERROR_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `Furtu website error (${r.source}) on ${path || '/'}: ${message}` }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
  } catch (err) {
    log.error('could not record error', { err });
  }
}
