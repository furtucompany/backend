// Signing and verifying staff session tokens (HS256 JWTs in HttpOnly cookies set by the API).
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../env';

export const SESSION_COOKIE = 'furtu_session';
export const SESSION_DAYS = 7;
// Short-lived tokens for two-step sign-in. Their claims differ from a session's (no uid/v),
// so verifySession can never accept one as a session.
export const PENDING_COOKIE = 'furtu_pending';
export const SETUP_COOKIE = 'furtu_setup';

export type SessionPayload = { uid: number; v: number };

const key = () => new TextEncoder().encode(env.SESSION_SECRET);

async function read(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return payload;
  } catch {
    return null;
  }
}

export async function signSession(payload: SessionPayload) {
  return new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(`${SESSION_DAYS}d`).sign(key());
}

export async function verifySession(token: string | undefined): Promise<SessionPayload | null> {
  const p = await read(token);
  if (!p || typeof p.uid !== 'number' || typeof p.v !== 'number') return null;
  return { uid: p.uid, v: p.v };
}

/** Password accepted, waiting for the authenticator code (5 minutes) */
export async function signPending(p: { uid: number; v: number }) {
  return new SignJWT({ pid: p.uid, pv: p.v }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(key());
}

export async function verifyPending(token: string | undefined): Promise<{ uid: number; v: number } | null> {
  const p = await read(token);
  if (!p || typeof p.pid !== 'number' || typeof p.pv !== 'number') return null;
  return { uid: p.pid, v: p.pv };
}

/** Setting up an authenticator: the new secret (already encrypted) waits for a first code (10 minutes) */
export async function signSetup(p: { uid: number; sealed: string }) {
  return new SignJWT({ sid: p.uid, s: p.sealed }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('10m').sign(key());
}

export async function verifySetup(token: string | undefined): Promise<{ uid: number; sealed: string } | null> {
  const p = await read(token);
  if (!p || typeof p.sid !== 'number' || typeof p.s !== 'string') return null;
  return { uid: p.sid, sealed: p.s };
}
