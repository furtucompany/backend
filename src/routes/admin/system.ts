import { createRoute, z } from '@hono/zod-openapi';
import bcrypt from 'bcryptjs';
import { asc, count, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../../db';
import { seedSettings } from '../../db/seed-data';
import { env } from '../../env';
import { logActivity } from '../../lib/activity';
import { ApiError, invalid } from '../../lib/errors';
import { plain } from '../../lib/plain';
import { rateLimit } from '../../lib/rate-limit';
import { seal } from '../../lib/secret';
import { fieldErrors } from '../../lib/validation';
import { requireAdmin, type AuthEnv } from '../../middleware/auth';
import { body, errors, json, router } from '../../openapi/route';
import {
  ActivityListSchema,
  AdminSettingsSchema,
  IdParam,
  MailSettingsSchema,
  OkMessageSchema,
  RoleSchema,
  StaffUserSchema,
  SystemSchema,
} from '../../openapi/schemas';
import { getMailConfig, MAIL_DEFAULTS, sendTestEmail } from '../../services/mail';
import { revalidateWeb, TAGS } from '../../services/revalidate';
import { storageReachable } from '../../services/storage';
import { BACKUP_KEY } from './enquiries';

/** Administrator-only pages: contact settings, staff users, email, the activity log and the System page */
export const adminSystemRoutes = router<AuthEnv>();
const security = [{ StaffSession: [] }];

// every route in this file is for administrators only
for (const path of ['/settings', '/users', '/users/*', '/mail', '/mail/*', '/activity', '/system', '/system/*']) {
  adminSystemRoutes.use(path, async (c, next) => {
    requireAdmin(c);
    await next();
  });
}

const s = (max: number) => z.string().trim().max(max);

/* ── Contact settings ────────────────────────────────── */

const settingsSchema = z.object({
  email: z.email('Enter a valid email.'),
  phone: s(120),
  whatsapp: z.string().trim().regex(/^\+?[\d\s-]{0,20}$/, 'Digits only, in international format.'),
  address: s(160),
  hours: s(120),
  notifyEmail: z.union([z.literal(''), z.email('Enter a valid email.')]),
  linkedin: z.union([z.literal(''), z.url('Enter a full URL (https://…).')]),
  facebook: z.union([z.literal(''), z.url('Enter a full URL (https://…).')]),
  telegram: z.union([z.literal(''), z.url('Enter a full URL (https://…).')]),
});

adminSystemRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/settings',
    tags: ['Admin · Settings'],
    security,
    summary: 'Contact details and social links (administrators only)',
    responses: { 200: json(AdminSettingsSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const [rows, mail] = await Promise.all([db.select().from(schema.settings), getMailConfig()]);
    const saved = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const values = Object.fromEntries(Object.entries(seedSettings).map(([k, v]) => [k, saved[k] ?? v]));
    return c.json({ values, mailReady: mail.source !== 'none' }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/settings',
    tags: ['Admin · Settings'],
    security,
    summary: 'Save contact details and social links',
    description: 'WhatsApp is stored as digits only. The website updates at once.',
    request: body(z.record(z.string(), z.unknown()).openapi('SettingsInput', { description: 'email, phone, whatsapp, address, hours, notifyEmail, linkedin, facebook, telegram' })),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const raw = Object.fromEntries(Object.keys(seedSettings).map((k) => [k, String(input[k] ?? '').trim()]));
    const parsed = settingsSchema.safeParse(raw);
    if (!parsed.success) throw invalid(fieldErrors(parsed.error));
    const data = { ...parsed.data, whatsapp: parsed.data.whatsapp.replace(/\D/g, '') };
    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(data)) {
        await tx.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
    });
    revalidateWeb(TAGS.settings);
    await logActivity(c.var.user, 'Changed settings');
    return c.json({ ok: true as const, message: 'Settings saved. The website is updated.' }, 200);
  },
);

/* ── Staff users ─────────────────────────────────────── */

const userTags = ['Admin · Users'];
const password = z.string().min(10, 'Use at least 10 characters.').max(200);

adminSystemRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/users',
    tags: userTags,
    security,
    summary: 'Everyone who can sign in to the admin',
    responses: { 200: json(z.array(StaffUserSchema)), ...errors(401, 403) },
  }),
  async (c) => {
    const u = schema.users;
    const rows = await db.select().from(u).orderBy(asc(u.createdAt), asc(u.id));
    return c.json(
      rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        twoStep: !!r.totpSecret,
        lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      200,
    );
  },
);

const NewUserBody = z
  .object({ email: z.email('Enter a valid email.'), name: s(80).default(''), role: RoleSchema, password })
  .openapi('NewUserInput');

adminSystemRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/users',
    tags: userTags,
    security,
    summary: 'Add a staff user',
    request: body(NewUserBody),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const d = c.req.valid('json');
    const email = d.email.toLowerCase();
    if (await db.query.users.findFirst({ where: eq(schema.users.email, email) })) {
      throw invalid({ email: 'A user with this email already exists.' });
    }
    await db.insert(schema.users).values({ email, name: d.name, role: d.role, passwordHash: await bcrypt.hash(d.password, 12) });
    await logActivity(c.var.user, 'Added user', `${email} (${d.role})`);
    return c.json({ ok: true as const, message: `Added ${email}. Share the password with them securely.` }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/users/{id}/password',
    tags: userTags,
    security,
    summary: "Set a new password for someone (signs them out everywhere)",
    request: { params: IdParam, ...body(z.object({ password }).openapi('ResetPasswordInput')) },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const [row] = await db
      .update(schema.users)
      .set({ passwordHash: await bcrypt.hash(c.req.valid('json').password, 12), sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(eq(schema.users.id, c.req.valid('param').id))
      .returning({ email: schema.users.email });
    if (!row) throw new ApiError(404, 'not_found', 'This user no longer exists.');
    await logActivity(c.var.user, 'Reset a password', row.email);
    return c.json({ ok: true as const, message: 'Password reset. They have been signed out everywhere.' }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/users/{id}/role',
    tags: userTags,
    security,
    summary: 'Make someone an administrator or an editor (not yourself)',
    request: { params: IdParam, ...body(z.object({ role: RoleSchema }).openapi('RoleInput')) },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 409, 422) },
  }),
  async (c) => {
    const id = c.req.valid('param').id;
    if (id === c.var.user.id) throw new ApiError(409, 'conflict', 'You cannot change your own role.');
    const role = c.req.valid('json').role;
    const [row] = await db.update(schema.users).set({ role }).where(eq(schema.users.id, id)).returning();
    if (!row) throw new ApiError(404, 'not_found', 'This user no longer exists.');
    await logActivity(c.var.user, 'Changed user role', `${row.email} → ${role}`);
    return c.json({ ok: true as const, message: 'Role changed.' }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/users/{id}/reset-two-step',
    tags: userTags,
    security,
    summary: 'Turn off two-step login for someone who lost their phone and recovery codes (signs them out everywhere)',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const [row] = await db
      .update(schema.users)
      .set({ totpSecret: '', totpLastStep: 0, recoveryCodes: [], sessionVersion: sql`${schema.users.sessionVersion} + 1` })
      .where(eq(schema.users.id, c.req.valid('param').id))
      .returning({ email: schema.users.email });
    if (!row) throw new ApiError(404, 'not_found', 'This user no longer exists.');
    await logActivity(c.var.user, 'Turned off two-step login for', row.email);
    return c.json({ ok: true as const, message: 'Two-step login turned off. They can sign in with their password and set it up again.' }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/users/{id}',
    tags: userTags,
    security,
    summary: 'Remove a staff user (not yourself)',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 409) },
  }),
  async (c) => {
    const id = c.req.valid('param').id;
    if (id === c.var.user.id) throw new ApiError(409, 'conflict', 'You cannot remove yourself.');
    const [row] = await db.delete(schema.users).where(eq(schema.users.id, id)).returning();
    if (!row) throw new ApiError(404, 'not_found', 'This user no longer exists.');
    await logActivity(c.var.user, 'Removed user', row.email);
    return c.json({ ok: true as const, message: `Removed ${row.email}.` }, 200);
  },
);

/* ── Email ───────────────────────────────────────────── */

const mailTags = ['Admin · Email'];

adminSystemRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/mail',
    tags: mailTags,
    security,
    summary: 'Mail server and automatic-reply settings (the password is never sent back)',
    responses: { 200: json(MailSettingsSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const [cfg, passRow, notify] = await Promise.all([
      getMailConfig(),
      db.query.settings.findFirst({ where: eq(schema.settings.key, 'mail.pass') }),
      db.query.settings.findFirst({ where: eq(schema.settings.key, 'notifyEmail') }),
    ]);
    const admin = cfg.source === 'admin';
    return c.json(
      {
        source: cfg.source,
        // server-set (environment) details are shown only by host; the form edits the admin's own
        host: cfg.host,
        port: cfg.port,
        user: admin ? cfg.user : '',
        from: cfg.from,
        hasPassword: !!passRow?.value,
        autoReply: cfg.autoReply,
        autoSubject: cfg.autoSubject,
        autoBody: cfg.autoBody,
        notifyEmail: notify?.value ?? seedSettings.notifyEmail,
        defaults: { autoSubject: MAIL_DEFAULTS.autoSubject, autoBody: MAIL_DEFAULTS.autoBody },
      },
      200,
    );
  },
);

const MailBody = z
  .object({
    host: z
      .string()
      .trim()
      .max(200)
      .regex(/^[A-Za-z0-9.-]*$/, 'Use a server name such as smtp.example.com.'),
    port: z.coerce.number().int().min(1, 'Use a port such as 587 or 465.').max(65535).default(587),
    user: s(200).default(''),
    pass: z.string().max(500).optional().openapi({ description: 'Leave empty to keep the saved password' }),
    clearPass: z.boolean().optional().openapi({ description: 'Remove the saved password' }),
    from: z.string().trim().max(200).regex(/^[^\r\n]*$/, 'Use a single line.').default(''),
    autoReply: z.boolean().default(false),
    autoSubject: s(200).default(''),
    autoBody: s(5000).default(''),
  })
  .openapi('MailSettingsInput');

adminSystemRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/mail',
    tags: mailTags,
    security,
    summary: 'Save mail server and automatic-reply settings',
    description: 'An empty host switches back to the server settings (or off) and removes the saved password.',
    request: body(MailBody),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const d = c.req.valid('json');
    const values: Record<string, string> = {
      'mail.host': d.host,
      'mail.port': String(d.port),
      'mail.user': d.user,
      'mail.from': d.from,
      'mail.autoReply': d.autoReply ? '1' : '',
      'mail.autoSubject': d.autoSubject,
      'mail.autoBody': d.autoBody,
    };
    // the password is write-only: an empty box keeps the saved one
    if (d.pass) values['mail.pass'] = seal(d.pass);
    else if (d.clearPass || !d.host) values['mail.pass'] = '';
    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(values)) {
        await tx.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
      }
    });
    await logActivity(c.var.user, 'Changed email settings');
    const cfg = await getMailConfig();
    const message = d.autoReply && cfg.source === 'none' ? 'Saved. Automatic replies will start once a mail server is set.' : 'Email settings saved.';
    return c.json({ ok: true as const, message }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/mail/test',
    tags: mailTags,
    security,
    summary: 'Send a test email (5 per 10 minutes)',
    request: body(z.object({ to: z.email('Enter a valid email address.') }).openapi('TestEmailInput')),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422, 429, 502) },
  }),
  async (c) => {
    const { to } = c.req.valid('json');
    if (!(await rateLimit(`mailtest:${c.var.user.id}`, 5, 10 * 60 * 1000)).ok) {
      throw new ApiError(429, 'rate_limited', 'Too many test emails. Try again in a few minutes.');
    }
    const res = await sendTestEmail(to);
    if (!res.ok) throw new ApiError(502, 'mail_failed', res.error);
    return c.json({ ok: true as const, message: `Test email sent to ${to}. Check the inbox (and spam folder).` }, 200);
  },
);

/* ── Activity log ────────────────────────────────────── */

const ACTIVITY_PER_PAGE = 50;

adminSystemRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/activity',
    tags: ['Admin · Activity'],
    security,
    summary: 'Who changed what, newest first, 50 per page',
    request: { query: z.object({ page: z.string().optional().openapi({ param: { name: 'page', in: 'query' } }) }) },
    responses: { 200: json(ActivityListSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const page = Math.max(1, Math.floor(Number(c.req.valid('query').page)) || 1);
    const [rows, [{ total }]] = await Promise.all([
      db
        .select()
        .from(schema.activity)
        .orderBy(desc(schema.activity.id))
        .limit(ACTIVITY_PER_PAGE)
        .offset((page - 1) * ACTIVITY_PER_PAGE),
      db.select({ total: count() }).from(schema.activity),
    ]);
    return c.json(
      { items: plain(rows), total, page, pages: Math.max(1, Math.ceil(total / ACTIVITY_PER_PAGE)), perPage: ACTIVITY_PER_PAGE },
      200,
    );
  },
);

/* ── System ──────────────────────────────────────────── */

const sysTags = ['Admin · System'];

adminSystemRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/system',
    tags: sysTags,
    security,
    summary: 'Health checks and the latest errors',
    responses: { 200: json(SystemSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const dbOk = await db
      .execute(sql`select 1`)
      .then(() => true)
      .catch(() => false);
    const [storageOk, backupRow, errorRows, mail, users] = await Promise.all([
      storageReachable(),
      db.query.settings.findFirst({ where: eq(schema.settings.key, BACKUP_KEY) }),
      db.select().from(schema.errorLog).orderBy(desc(schema.errorLog.lastAt)).limit(50),
      getMailConfig(),
      db.select({ totp: schema.users.totpSecret, role: schema.users.role }).from(schema.users),
    ]);
    const admins = users.filter((u) => u.role === 'admin');
    const adminsWithout = admins.filter((u) => !u.totp).length;
    const site = env.WEB_URL;
    const checks = [
      { label: 'Database', ok: dbOk, text: dbOk ? 'Answering' : 'Not answering. Check the API logs.' },
      {
        label: 'Photo storage',
        ok: storageOk,
        text: storageOk ? `Bucket "${env.S3_BUCKET}" is reachable.` : `Bucket "${env.S3_BUCKET}" cannot be reached: photo uploads will fail.`,
      },
      {
        label: 'Backups',
        ok: true,
        text:
          'The database is hosted; the host keeps backups. ' +
          (backupRow?.value ? `A full copy was last downloaded on ${backupRow.value.slice(0, 10)}.` : 'You can also download a full copy below.'),
      },
      {
        label: 'Email',
        ok: mail.source !== 'none',
        text: mail.source === 'none' ? 'Not set up: you will not get emails about new enquiries.' : `Sending through ${mail.host}`,
      },
      {
        label: 'Two-step login',
        ok: adminsWithout === 0,
        text:
          adminsWithout === 0
            ? 'Every administrator uses two-step login.'
            : `${adminsWithout} of ${admins.length} administrators do not use two-step login yet (Account → Two-step login).`,
      },
      {
        label: 'Website address',
        ok: !/localhost|127\.0\.0\.1/.test(site),
        text: /localhost|127\.0\.0\.1/.test(site) ? `WEB_URL is ${site}: Google and share previews will get the wrong address.` : site,
      },
    ];
    return c.json({ checks, errors: plain(errorRows), lastBackupAt: backupRow?.value || null }, 200);
  },
);

adminSystemRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/system/errors',
    tags: sysTags,
    security,
    summary: 'Clear the error list',
    responses: { 200: json(OkMessageSchema), ...errors(401, 403) },
  }),
  async (c) => {
    await db.delete(schema.errorLog);
    await logActivity(c.var.user, 'Cleared the error list');
    return c.json({ ok: true as const, message: 'Error list cleared.' }, 200);
  },
);
