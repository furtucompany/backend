import { eq, lt, sql } from 'drizzle-orm';
import { db, schema } from '../db';

/**
 * Fixed-window rate limit, stored in the database: limits survive a restart and are shared by
 * every API instance using the same database. One atomic upsert per call.
 */
export async function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const t = schema.rateLimits;
  const [row] = await db
    .insert(t)
    .values({ key, count: 1, resetAt: now + windowMs })
    .onConflictDoUpdate({
      target: t.key,
      // a window that has ended starts again at 1
      set: {
        count: sql`CASE WHEN ${t.resetAt} < ${now} THEN 1 ELSE ${t.count} + 1 END`,
        resetAt: sql`CASE WHEN ${t.resetAt} < ${now} THEN ${now + windowMs}::bigint ELSE ${t.resetAt} END`,
      },
    })
    .returning({ count: t.count, resetAt: t.resetAt });
  // now and then, clear windows that ended long ago
  if (Math.random() < 0.02) await db.delete(t).where(lt(t.resetAt, now - 24 * 60 * 60 * 1000));
  return { ok: row.count <= limit, retryAfter: Math.max(0, Math.ceil((Number(row.resetAt) - now) / 1000)) };
}

export async function resetRateLimit(key: string) {
  await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
}

/**
 * Client IP behind `hops` trusted proxies. Each proxy appends the address it received the
 * request from, so the entry `hops` places from the right was written by our outermost
 * proxy and can't be forged. Entries further left come from the client and are ignored.
 */
export function clientIp(headers: Headers, hops = 1): string {
  const chain = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const ip = hops > 0 && chain.length > 0 ? chain[Math.max(0, chain.length - hops)] : headers.get('x-real-ip') || 'local';
  return ip.slice(0, 64);
}
