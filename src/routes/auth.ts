import { createRoute, z } from '@hono/zod-openapi';
import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import QRCode from 'qrcode';
import { db, schema } from '../db';
import type { User } from '../db/schema';
import { env, secureCookies } from '../env';
import { logActivity } from '../lib/activity';
import { ApiError, invalid } from '../lib/errors';
import { clientIp, rateLimit, resetRateLimit } from '../lib/rate-limit';
import { seal, unseal } from '../lib/secret';
import { PENDING_COOKIE, SETUP_COOKIE, signPending, signSetup, verifyPending, verifySetup } from '../lib/session-token';
import { hashRecoveryCode, newRecoveryCodes, newSecret, otpauthUri, verifyCode } from '../lib/totp';
import { cookieOptions, createSession, destroySession, requireUser, type AuthEnv } from '../middleware/auth';
import { body, errors, json, router } from '../openapi/route';
import { LoginResultSchema, MeSchema, OkMessageSchema, OkSchema, RecoveryCodesSchema, TwoStepSetupSchema } from '../openapi/schemas';

/**
 * Staff sign-in and account security, with the same rules as the original admin:
 * 5 tries per 15 minutes, the same answer (and time) for an unknown email and a wrong password,
 * optional two-step login with an authenticator app and ten one-time recovery codes.
 * All cookies are HttpOnly; a changed password or "sign out everywhere" ends every other session.
 */
export const authRoutes = router<AuthEnv>();
const tags = ['Auth'];

// compared against when the email is unknown, so both cases take the same time
let dummyHash: string | undefined;
const getDummyHash = async () => (dummyHash ??= await bcrypt.hash('furtu-timing-guard', 12));

const retryMinutes = (s: number) => Math.ceil(s / 60);
const tooMany = (c: Context, retryAfter: number) => {
  c.header('Retry-After', String(retryAfter));
  return new ApiError(429, 'rate_limited', `Too many attempts. Try again in ${retryMinutes(retryAfter)} minutes.`);
};

function me(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    twoStep: !!user.totpSecret,
    recoveryCodesLeft: user.totpSecret ? user.recoveryCodes.length : 0,
  };
}

async function finishLogin(c: Context, user: User, note: string) {
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
  await createSession(c, user);
  await logActivity(user, note);
}

const LoginBody = z.object({ email: z.string().max(200), password: z.string().max(200) }).openapi('LoginInput');

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/login',
    tags,
    summary: 'Sign in with email and password',
    description: 'Sets the session cookie, or (with two-step login on) a 5-minute cookie and `{ step: "code" }`: then call /v1/auth/login/code.',
    request: body(LoginBody),
    responses: { 200: json(LoginResultSchema), ...errors(401, 403, 422, 429) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const email = input.email.trim().toLowerCase();
    const ip = clientIp(c.req.raw.headers, env.TRUSTED_PROXY_HOPS);
    // per address across all emails first, so trying many emails can't keep the server busy hashing
    const perIp = await rateLimit(`login-ip:${ip}`, 30, 15 * 60 * 1000);
    if (!perIp.ok) throw tooMany(c, perIp.retryAfter);
    const key = `login:${ip}:${email}`;
    const limit = await rateLimit(key, 5, 15 * 60 * 1000);
    if (!limit.ok) throw tooMany(c, limit.retryAfter);

    const user = email ? await db.query.users.findFirst({ where: eq(schema.users.email, email) }) : undefined;
    const ok = await bcrypt.compare(input.password, user?.passwordHash ?? (await getDummyHash()));
    if (!user || !ok) throw new ApiError(401, 'unauthorized', 'Email or password is incorrect.');

    await resetRateLimit(key);
    await resetRateLimit(`login-ip:${ip}`);
    // two-step login: the password was right; now ask for the authenticator code
    if (user.totpSecret) {
      setCookie(c, PENDING_COOKIE, await signPending({ uid: user.id, v: user.sessionVersion }), cookieOptions(5 * 60));
      return c.json({ step: 'code' as const }, 200);
    }
    await finishLogin(c, user, 'Signed in');
    return c.json({ step: 'done' as const, user: me(user) }, 200);
  },
);

const CodeBody = z.object({ code: z.string().max(40) }).openapi('CodeInput');
const expired = () => new ApiError(401, 'unauthorized', 'This sign-in has expired. Please enter your password again.');

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/login/code',
    tags,
    summary: 'Second step: a code from the authenticator app, or a one-time recovery code',
    request: body(CodeBody),
    responses: { 200: json(LoginResultSchema), ...errors(401, 403, 422, 429) },
  }),
  async (c) => {
    const pending = await verifyPending(getCookie(c, PENDING_COOKIE));
    if (!pending) throw expired();
    const limit = await rateLimit(`2fa:${pending.uid}`, 5, 15 * 60 * 1000);
    if (!limit.ok) throw tooMany(c, limit.retryAfter);

    const user = await db.query.users.findFirst({ where: eq(schema.users.id, pending.uid) });
    if (!user || user.sessionVersion !== pending.v || !user.totpSecret) throw expired();

    const code = c.req.valid('json').code.trim();
    let note = 'Signed in (two-step)';
    let current = user;
    const step = verifyCode(unseal(user.totpSecret), code, user.totpLastStep);
    if (step !== null) {
      await db.update(schema.users).set({ totpLastStep: step }).where(eq(schema.users.id, user.id));
    } else {
      const hash = hashRecoveryCode(code);
      if (!code || !user.recoveryCodes.includes(hash)) throw invalid({ code: 'That code is not right, or has already been used.' }, 'That code is not right, or has already been used.');
      const left = user.recoveryCodes.filter((h) => h !== hash);
      await db.update(schema.users).set({ recoveryCodes: left }).where(eq(schema.users.id, user.id));
      current = { ...user, recoveryCodes: left };
      note = `Signed in with a recovery code (${left.length} left)`;
    }
    deleteCookie(c, PENDING_COOKIE, { path: '/', secure: secureCookies });
    await resetRateLimit(`2fa:${pending.uid}`);
    await finishLogin(c, current, note);
    return c.json({ step: 'done' as const, user: me(current) }, 200);
  },
);

authRoutes.openapi(
  createRoute({ method: 'post', path: '/logout', tags, summary: 'Sign out on this device', responses: { 200: json(OkSchema), ...errors(403) } }),
  (c) => {
    destroySession(c);
    return c.json({ ok: true as const }, 200);
  },
);

/* ── Signed in from here on ──────────────────────────── */

const signedIn = { security: [{ StaffSession: [] }] };
authRoutes.use('/me', requireUser);
authRoutes.use('/password', requireUser);
authRoutes.use('/sign-out-everywhere', requireUser);
authRoutes.use('/two-step/*', requireUser);

const loadUser = async (id: number) => {
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, id) });
  if (!user) throw new ApiError(401, 'unauthorized', 'Please sign in.');
  return user;
};

authRoutes.openapi(
  createRoute({ method: 'get', path: '/me', tags, ...signedIn, summary: 'The signed-in staff member', responses: { 200: json(MeSchema), ...errors(401) } }),
  async (c) => c.json(me(await loadUser(c.var.user.id)), 200),
);

const passwordSchema = z.string().min(10, 'Use at least 10 characters.').max(200);
const PasswordBody = z.object({ current: z.string().max(200), password: z.string().max(200), confirm: z.string().max(200) }).openapi('ChangePasswordInput');

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/password',
    tags,
    ...signedIn,
    summary: 'Change your own password (signs out your other devices)',
    request: body(PasswordBody),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const user = await loadUser(c.var.user.id);
    if (!(await bcrypt.compare(input.current, user.passwordHash))) throw invalid({ current: 'Current password is incorrect.' }, 'Current password is incorrect.');
    const next = passwordSchema.safeParse(input.password);
    if (!next.success) throw invalid({ password: next.error.issues[0].message }, next.error.issues[0].message);
    if (next.data !== input.confirm) throw invalid({ confirm: 'The new passwords do not match.' }, 'The new passwords do not match.');

    // bumping the session version signs out every other device
    const [updated] = await db
      .update(schema.users)
      .set({ passwordHash: await bcrypt.hash(next.data, 12), sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(eq(schema.users.id, user.id))
      .returning();
    await createSession(c, updated);
    await logActivity(user, 'Changed own password');
    return c.json({ ok: true as const, message: 'Password changed. Other devices have been signed out.' }, 200);
  },
);

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/sign-out-everywhere',
    tags,
    ...signedIn,
    summary: 'Sign out on every device, including this one',
    responses: { 200: json(OkSchema), ...errors(401, 403) },
  }),
  async (c) => {
    await db
      .update(schema.users)
      .set({ sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(eq(schema.users.id, c.var.user.id));
    destroySession(c);
    return c.json({ ok: true as const }, 200);
  },
);

/* ── Two-step login ──────────────────────────────────── */

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/two-step/start',
    tags,
    ...signedIn,
    summary: 'Turn on two-step login, step 1: a new secret as a QR code and as text',
    description: 'The secret waits (encrypted, in a 10-minute cookie) until /two-step/confirm proves the app is set up.',
    responses: { 200: json(TwoStepSetupSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const user = c.var.user;
    const secret = newSecret();
    setCookie(c, SETUP_COOKIE, await signSetup({ uid: user.id, sealed: seal(secret) }), cookieOptions(10 * 60));
    const uri = otpauthUri(secret, user.email, 'Furtu admin');
    const qr = await QRCode.toString(uri, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    return c.json({ secret: secret.replace(/(.{4})/g, '$1 ').trim(), qr, uri }, 200);
  },
);

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/two-step/confirm',
    tags,
    ...signedIn,
    summary: 'Turn on two-step login, step 2: the first code from the app. Returns the recovery codes (shown once).',
    request: body(CodeBody),
    responses: { 200: json(RecoveryCodesSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const user = c.var.user;
    const setup = await verifySetup(getCookie(c, SETUP_COOKIE));
    if (!setup || setup.uid !== user.id) throw invalid({ code: 'Setting up took too long. Please start again.' }, 'Setting up took too long. Please start again.');
    const secret = unseal(setup.sealed);
    const step = secret ? verifyCode(secret, c.req.valid('json').code) : null;
    if (step === null) {
      const msg = 'That code is not right. Check the time on your phone and try the newest code.';
      throw invalid({ code: msg }, msg);
    }
    const codes = newRecoveryCodes();
    await db
      .update(schema.users)
      .set({ totpSecret: seal(secret), totpLastStep: step, recoveryCodes: codes.map(hashRecoveryCode) })
      .where(eq(schema.users.id, user.id));
    deleteCookie(c, SETUP_COOKIE, { path: '/', secure: secureCookies });
    await logActivity(user, 'Turned on two-step login');
    return c.json({ ok: true as const, message: 'Two-step login is on.', codes }, 200);
  },
);

const PasswordOnly = z.object({ password: z.string().max(200) }).openapi('PasswordInput');
async function checkPassword(userId: number, password: string) {
  const user = await loadUser(userId);
  if (!(await bcrypt.compare(password, user.passwordHash))) throw invalid({ password: 'Password is incorrect.' }, 'Password is incorrect.');
}

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/two-step/disable',
    tags,
    ...signedIn,
    summary: 'Turn off two-step login (needs your password)',
    request: body(PasswordOnly),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const user = c.var.user;
    await checkPassword(user.id, c.req.valid('json').password);
    await db.update(schema.users).set({ totpSecret: '', totpLastStep: 0, recoveryCodes: [] }).where(eq(schema.users.id, user.id));
    await logActivity(user, 'Turned off two-step login');
    return c.json({ ok: true as const, message: 'Two-step login is off.' }, 200);
  },
);

authRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/two-step/recovery-codes',
    tags,
    ...signedIn,
    summary: 'Make new recovery codes (needs your password); the old ones stop working',
    request: body(PasswordOnly),
    responses: { 200: json(RecoveryCodesSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const user = c.var.user;
    await checkPassword(user.id, c.req.valid('json').password);
    const codes = newRecoveryCodes();
    await db.update(schema.users).set({ recoveryCodes: codes.map(hashRecoveryCode) }).where(eq(schema.users.id, user.id));
    await logActivity(user, 'Made new recovery codes');
    return c.json({ ok: true as const, message: 'New recovery codes made. The old ones no longer work.', codes }, 200);
  },
);
