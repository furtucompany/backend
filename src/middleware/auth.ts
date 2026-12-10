import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { env, secureCookies } from '../env';
import { ApiError } from '../lib/errors';
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from '../lib/session-token';

export type CurrentUser = { id: number; email: string; name: string; role: 'admin' | 'editor' };
export type AuthEnv = { Variables: { user: CurrentUser } };

/**
 * Cookies set by the API on its own address. The admin (another *.app.aletcloud.com address, or
 * admin.<domain>) is the same site, so SameSite=Lax cookies travel with its credentialed requests.
 */
export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: secureCookies,
  sameSite: 'Lax' as const,
  path: '/',
  maxAge,
});

export async function createSession(c: Context, user: { id: number; sessionVersion: number }) {
  setCookie(c, SESSION_COOKIE, await signSession({ uid: user.id, v: user.sessionVersion }), cookieOptions(SESSION_DAYS * 24 * 60 * 60));
}

export function destroySession(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: secureCookies });
}

/** The signed-in staff member, checked against the database (a changed password or sign-out-everywhere ends old sessions). */
export async function currentUser(c: Context): Promise<CurrentUser | null> {
  const session = await verifySession(getCookie(c, SESSION_COOKIE));
  if (!session) return null;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, session.uid) });
  if (!user || user.sessionVersion !== session.v) return null;
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/** Rejects requests without a valid staff session. Puts the user on `c.var.user`. */
export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const user = await currentUser(c);
  if (!user) throw new ApiError(401, 'unauthorized', 'Please sign in.');
  c.set('user', user);
  await next();
});

/** For actions only administrators may take (users, settings, email, system, deleting). */
export function requireAdmin(c: Context<AuthEnv>): CurrentUser {
  const user = c.var.user;
  if (user.role !== 'admin') throw new ApiError(403, 'forbidden', 'Only administrators can do this.');
  return user;
}

/**
 * CSRF guard for cookie-authenticated routes: a request that changes something must come from the
 * admin's own address. Browsers always send Origin on cross-site POST/PUT/PATCH/DELETE.
 */
export const requireAdminOrigin = createMiddleware(async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && c.req.header('origin') !== env.ADMIN_URL) {
    throw new ApiError(403, 'forbidden', 'This request did not come from the Furtu admin.');
  }
  await next();
});
