import { createRoute, z } from '@hono/zod-openapi';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, or, type SQL } from 'drizzle-orm';
import type { Context } from 'hono';
import { db, schema } from '../../db';
import { logActivity } from '../../lib/activity';
import { ENQUIRY_STATUSES, type EnquiryStatus } from '../../lib/constants';
import { ApiError } from '../../lib/errors';
import { plain } from '../../lib/plain';
import { rateLimit } from '../../lib/rate-limit';
import { requireAdmin, type AuthEnv } from '../../middleware/auth';
import { body, errors, json, router } from '../../openapi/route';
import {
  EnquiryDetailSchema,
  EnquiryListSchema,
  EnquirySchema,
  EnquiryStatusSchema,
  IdParam,
  OkMessageSchema,
  SubscriberListSchema,
} from '../../openapi/schemas';
import { getSiteContent } from '../../services/data';
import { getMailConfig, sendReply } from '../../services/mail';

/** Enquiries from the website form, newsletter subscribers, and their CSV / JSON exports */
export const adminEnquiryRoutes = router<AuthEnv>();
const tags = ['Admin · Enquiries'];
const security = [{ StaffSession: [] }];
const PER_PAGE = 25;

const findEnquiry = async (id: number) => {
  const row = await db.query.enquiries.findFirst({ where: eq(schema.enquiries.id, id) });
  if (!row) throw new ApiError(404, 'not_found', 'This enquiry no longer exists.');
  return row;
};
const q = (name: string, description?: string) => ({ param: { name, in: 'query' as const }, description });

/* ── Enquiries ───────────────────────────────────────── */

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/enquiries',
    tags,
    security,
    summary: 'Enquiries, newest first, 25 per page, with optional filters',
    request: {
      query: z.object({
        status: z.string().optional().openapi(q('status', 'One of the enquiry statuses; anything else means all')),
        intent: z.string().optional().openapi(q('intent', 'An enquiry type label')),
        q: z.string().optional().openapi(q('q', 'Searches name, email, company, product, country and message')),
        page: z.string().optional().openapi(q('page')),
      }),
    },
    responses: { 200: json(EnquiryListSchema), ...errors(401) },
  }),
  async (c) => {
    const sp = c.req.valid('query');
    const e = schema.enquiries;
    const status = (ENQUIRY_STATUSES as readonly string[]).includes(sp.status ?? '') ? (sp.status as EnquiryStatus) : null;
    // enquiry types offered now, plus any older ones still in the data
    const [site, older] = await Promise.all([getSiteContent(), db.selectDistinct({ i: e.intent }).from(e)]);
    const intents = [...new Set([...site.contact.types.map((t) => t.label), ...older.map((r) => r.i)])];
    const intent = intents.includes(sp.intent ?? '') ? sp.intent! : '';
    const text = (sp.q ?? '').trim().slice(0, 100);
    const page = Math.max(1, Math.floor(Number(sp.page)) || 1);

    const where: SQL[] = [];
    if (status) where.push(eq(e.status, status));
    if (intent) where.push(eq(e.intent, intent));
    if (text) {
      // % and _ typed by staff are matched literally
      const p = `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      where.push(or(ilike(e.name, p), ilike(e.email, p), ilike(e.company, p), ilike(e.product, p), ilike(e.country, p), ilike(e.message, p))!);
    }
    const filter = where.length ? and(...where) : undefined;

    const [rows, [{ total }], counts] = await Promise.all([
      db
        .select()
        .from(e)
        .where(filter)
        .orderBy(desc(e.createdAt), desc(e.id))
        .limit(PER_PAGE)
        .offset((page - 1) * PER_PAGE),
      db.select({ total: count() }).from(e).where(filter),
      db.select({ status: e.status, n: count() }).from(e).groupBy(e.status),
    ]);
    return c.json(
      {
        items: plain(rows),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / PER_PAGE)),
        perPage: PER_PAGE,
        counts: Object.fromEntries(counts.map((r) => [r.status, r.n])),
        all: counts.reduce((s, r) => s + r.n, 0),
        intents,
      },
      200,
    );
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/enquiries/{id}',
    tags,
    security,
    summary: 'One enquiry with the emails sent about it (replies and the automatic confirmation)',
    request: { params: IdParam },
    responses: { 200: json(EnquiryDetailSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const enquiry = await findEnquiry(c.req.valid('param').id);
    const [messages, mail] = await Promise.all([
      db.select().from(schema.enquiryMessages).where(eq(schema.enquiryMessages.enquiryId, enquiry.id)).orderBy(asc(schema.enquiryMessages.id)),
      getMailConfig(),
    ]);
    return c.json({ enquiry: plain(enquiry), messages: plain(messages), mailReady: mail.source !== 'none' }, 200);
  },
);

const UpdateBody = z
  .object({ status: EnquiryStatusSchema, notes: z.string().max(10000).default('') })
  .openapi('EnquiryUpdateInput');

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'patch',
    path: '/enquiries/{id}',
    tags,
    security,
    summary: 'Change the status and internal notes of an enquiry',
    request: { params: IdParam, ...body(UpdateBody) },
    responses: { 200: json(z.object({ ok: z.literal(true), message: z.string(), enquiry: EnquirySchema })), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const data = c.req.valid('json');
    const [row] = await db
      .update(schema.enquiries)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.enquiries.id, id))
      .returning();
    if (!row) throw new ApiError(404, 'not_found', 'This enquiry no longer exists.');
    return c.json({ ok: true as const, message: 'Saved.', enquiry: plain(row) }, 200);
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/enquiries/{id}/status',
    tags,
    security,
    summary: 'Change only the status of an enquiry (the quick buttons)',
    request: { params: IdParam, ...body(z.object({ status: EnquiryStatusSchema }).openapi('EnquiryStatusInput')) },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const [row] = await db
      .update(schema.enquiries)
      .set({ status: c.req.valid('json').status, updatedAt: new Date() })
      .where(eq(schema.enquiries.id, id))
      .returning({ id: schema.enquiries.id });
    if (!row) throw new ApiError(404, 'not_found', 'This enquiry no longer exists.');
    return c.json({ ok: true as const, message: 'Saved.' }, 200);
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/enquiries/{id}',
    tags,
    security,
    summary: 'Delete an enquiry and its emails (administrators only)',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const me = requireAdmin(c);
    const [row] = await db.delete(schema.enquiries).where(eq(schema.enquiries.id, c.req.valid('param').id)).returning();
    if (!row) throw new ApiError(404, 'not_found', 'This enquiry no longer exists.');
    await logActivity(me, 'Deleted enquiry', `${row.name} · ${row.product || row.intent}`);
    return c.json({ ok: true as const, message: 'Enquiry deleted.' }, 200);
  },
);

const ReplyBody = z
  .object({ subject: z.string().trim().min(1, 'Add a subject.').max(200), body: z.string().trim().min(1, 'Write a message.').max(10000) })
  .openapi('EnquiryReplyInput');

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/enquiries/{id}/reply',
    tags,
    security,
    summary: 'Email a reply to the buyer and keep a copy on the enquiry',
    description: 'A first reply moves a new enquiry to "in progress". 502 when the mail server refuses or is not set up.',
    request: { params: IdParam, ...body(ReplyBody) },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 422, 429, 502) },
  }),
  async (c) => {
    const user = c.var.user;
    const parsed = { data: c.req.valid('json') };
    const enquiry = await findEnquiry(c.req.valid('param').id);
    if (!(await rateLimit(`reply:${user.id}`, 30, 10 * 60 * 1000)).ok) {
      throw new ApiError(429, 'rate_limited', 'Too many emails in a short time. Try again in a few minutes.');
    }
    const res = await sendReply(enquiry, parsed.data.subject, parsed.data.body);
    if (!res.ok) throw new ApiError(502, 'mail_failed', res.error);

    await db
      .insert(schema.enquiryMessages)
      .values({ enquiryId: enquiry.id, kind: 'reply', subject: parsed.data.subject, body: parsed.data.body, sentBy: user.name || user.email });
    if (enquiry.status === 'new') {
      await db.update(schema.enquiries).set({ status: 'in_progress', updatedAt: new Date() }).where(eq(schema.enquiries.id, enquiry.id));
    }
    await logActivity(user, 'Replied to enquiry', `${enquiry.name} · ${enquiry.product || enquiry.intent}`);
    return c.json({ ok: true as const, message: `Sent to ${enquiry.email}.` }, 200);
  },
);

const BulkBody = z
  .object({
    op: z.union([EnquiryStatusSchema, z.literal('delete')]).openapi({ description: 'A status to set, or "delete" (administrators only)' }),
    ids: z.array(z.number().int().positive()).min(1).max(200),
  })
  .openapi('EnquiryBulkInput');

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/enquiries/bulk',
    tags,
    security,
    summary: 'Change the status of, or delete, the enquiries ticked in the list (up to 200)',
    request: body(BulkBody),
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const { op, ids } = c.req.valid('json');
    const unique = [...new Set(ids)];
    if (op === 'delete') {
      const me = requireAdmin(c);
      const gone = await db.delete(schema.enquiries).where(inArray(schema.enquiries.id, unique)).returning({ id: schema.enquiries.id });
      await logActivity(me, 'Deleted enquiries', `${gone.length} selected`);
      return c.json({ ok: true as const, message: `${gone.length} deleted.` }, 200);
    }
    const done = await db
      .update(schema.enquiries)
      .set({ status: op, updatedAt: new Date() })
      .where(inArray(schema.enquiries.id, unique))
      .returning({ id: schema.enquiries.id });
    await logActivity(c.var.user, `Marked enquiries ${op.replace('_', ' ')}`, `${done.length} selected`);
    return c.json({ ok: true as const, message: `${done.length} updated.` }, 200);
  },
);

/* ── Subscribers ─────────────────────────────────────── */

const subTags = ['Admin · Subscribers'];

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/subscribers',
    tags: subTags,
    security,
    summary: 'Newsletter subscribers, newest first (up to 500), with active / unsubscribed totals',
    request: { query: z.object({ q: z.string().optional().openapi(q('q', 'Part of an email address')) }) },
    responses: { 200: json(SubscriberListSchema), ...errors(401) },
  }),
  async (c) => {
    const s = schema.subscribers;
    const text = (c.req.valid('query').q ?? '').trim().slice(0, 100);
    const [rows, [active], [gone]] = await Promise.all([
      db
        .select()
        .from(s)
        .where(text ? ilike(s.email, `%${text.replace(/[\\%_]/g, (m) => `\\${m}`)}%`) : undefined)
        .orderBy(desc(s.createdAt))
        .limit(500),
      db.select({ n: count() }).from(s).where(isNull(s.unsubscribedAt)),
      db.select({ n: count() }).from(s).where(isNotNull(s.unsubscribedAt)),
    ]);
    return c.json({ items: plain(rows), active: active.n, unsubscribed: gone.n }, 200);
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/subscribers/{id}/toggle',
    tags: subTags,
    security,
    summary: 'Unsubscribe, or subscribe again',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const id = c.req.valid('param').id;
    const row = await db.query.subscribers.findFirst({ where: eq(schema.subscribers.id, id) });
    if (!row) throw new ApiError(404, 'not_found', 'This subscriber no longer exists.');
    await db
      .update(schema.subscribers)
      .set({ unsubscribedAt: row.unsubscribedAt ? null : new Date() })
      .where(eq(schema.subscribers.id, id));
    await logActivity(c.var.user, row.unsubscribedAt ? 'Resubscribed' : 'Unsubscribed', row.email);
    return c.json({ ok: true as const, message: row.unsubscribedAt ? 'Subscribed again.' : 'Unsubscribed.' }, 200);
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/subscribers/{id}',
    tags: subTags,
    security,
    summary: 'Delete a subscriber (administrators only)',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const me = requireAdmin(c);
    const [row] = await db.delete(schema.subscribers).where(eq(schema.subscribers.id, c.req.valid('param').id)).returning();
    if (!row) throw new ApiError(404, 'not_found', 'This subscriber no longer exists.');
    await logActivity(me, 'Deleted subscriber', row.email);
    return c.json({ ok: true as const, message: 'Subscriber deleted.' }, 200);
  },
);

/* ── Exports ─────────────────────────────────────────── */

const expTags = ['Admin · Exports'];

const csvCell = (v: unknown) => {
  let s = v instanceof Date ? v.toISOString() : String(v ?? '');
  // stop spreadsheet apps from treating a cell as a formula
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: Record<string, unknown>[]) =>
  rows.length ? [Object.keys(rows[0]).join(','), ...rows.map((r) => Object.values(r).map(csvCell).join(','))].join('\n') : '';

const today = () => new Date().toISOString().slice(0, 10);
const download = (c: Context, text: string, type: string, filename: string) =>
  c.body(text, 200, {
    'Content-Type': type,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  });

const csv = { 200: { description: 'CSV file (UTF-8 with a byte-order mark, for Excel)', content: { 'text/csv': { schema: z.string() } } } };

adminEnquiryRoutes.openapi(
  createRoute({ method: 'get', path: '/export/enquiries.csv', tags: expTags, security, summary: 'Every enquiry as a CSV file', responses: { ...csv, ...errors(401) } }),
  async (c) => {
    const e = schema.enquiries;
    const rows = await db
      .select({
        id: e.id,
        received: e.createdAt,
        status: e.status,
        intent: e.intent,
        product: e.product,
        quantity: e.quantity,
        name: e.name,
        company: e.company,
        email: e.email,
        phone: e.phone,
        country: e.country,
        message: e.message,
        notes: e.notes,
      })
      .from(e)
      .orderBy(desc(e.createdAt));
    return download(c, '﻿' + toCsv(rows), 'text/csv; charset=utf-8', `furtu-enquiries-${today()}.csv`) as never;
  },
);

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/export/subscribers.csv',
    tags: expTags,
    security,
    summary: 'Active newsletter subscribers as a CSV file',
    responses: { ...csv, ...errors(401) },
  }),
  async (c) => {
    const s = schema.subscribers;
    const rows = await db
      .select({ email: s.email, source: s.source, subscribed: s.createdAt })
      .from(s)
      .where(isNull(s.unsubscribedAt))
      .orderBy(desc(s.createdAt));
    return download(c, '﻿' + toCsv(rows), 'text/csv; charset=utf-8', `furtu-subscribers-${today()}.csv`) as never;
  },
);

/** The last full backup download, shown on the System page */
export const BACKUP_KEY = 'backup.lastAt';

adminEnquiryRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/export/backup.json',
    tags: expTags,
    security,
    summary: 'A full copy of the website data as JSON (administrators only)',
    description: 'Password hashes, two-step secrets and the saved mail password are left out. Uploaded photos stay in the bucket and are listed by address.',
    responses: { 200: { description: 'JSON file', content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } } }, ...errors(401, 403) },
  }),
  async (c) => {
    const me = requireAdmin(c);
    const [products, origins, teaGrades, faqs, content, settings, enquiries, messages, subscribers, media, users] = await Promise.all([
      db.select().from(schema.products),
      db.select().from(schema.origins),
      db.select().from(schema.teaGrades),
      db.select().from(schema.faqs),
      db.select().from(schema.siteContent),
      db.select().from(schema.settings),
      db.select().from(schema.enquiries),
      db.select().from(schema.enquiryMessages),
      db.select().from(schema.subscribers),
      db.select().from(schema.media),
      db
        .select({ email: schema.users.email, name: schema.users.name, role: schema.users.role, createdAt: schema.users.createdAt })
        .from(schema.users),
    ]);
    const now = new Date().toISOString();
    const backup = {
      exportedAt: now,
      exportedBy: me.email,
      note: 'Uploaded photo files are not included: they stay in the storage bucket at the addresses listed under "media".',
      products,
      origins,
      teaGrades,
      faqs,
      content,
      settings: settings.filter((s) => s.key !== 'mail.pass'),
      enquiries,
      enquiryMessages: messages,
      subscribers,
      media,
      users,
    };
    await db
      .insert(schema.settings)
      .values({ key: BACKUP_KEY, value: now })
      .onConflictDoUpdate({ target: schema.settings.key, set: { value: now } });
    await logActivity(me, 'Downloaded a backup');
    return download(c, JSON.stringify(backup, null, 2), 'application/json; charset=utf-8', `furtu-backup-${today()}.json`) as never;
  },
);
