import { createHash, timingSafeEqual } from 'node:crypto';
import { createRoute, z } from '@hono/zod-openapi';
import { asc, eq, max } from 'drizzle-orm';
import { db, schema } from '../db';
import { env } from '../env';
import { runInBackground } from '../lib/background';
import { ApiError, invalid } from '../lib/errors';
import { recordError } from '../lib/error-report';
import { clientIp, rateLimit } from '../lib/rate-limit';
import { fieldErrors } from '../lib/validation';
import { body, errors, json, router } from '../openapi/route';
import {
  ListsSchema,
  OkMessageSchema,
  PublicProductSchema,
  SettingsSchema,
  SiteSchema,
  SitemapSchema,
  SlugParam,
} from '../openapi/schemas';
import { getLists, getProduct, getProducts, getPublicSettings, getSettings, getSiteContent } from '../services/data';
import { sendAutoReply, sendEnquiryAlert } from '../services/mail';

/**
 * Public endpoints used by the website: server-side reads (cached by the website and refreshed when
 * staff change something) and the two browser forms (quote/enquiry and newsletter).
 */
export const publicRoutes = router();
const tags = ['Public'];

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/site',
    tags,
    summary: 'All page content and the home-page layout',
    responses: { 200: json(SiteSchema) },
  }),
  async (c) => c.json((await getSiteContent()) as unknown as z.infer<typeof SiteSchema>, 200),
);

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/products',
    tags,
    summary: 'Published products, in catalog order',
    responses: { 200: json(z.array(PublicProductSchema)) },
  }),
  async (c) => c.json(await getProducts(), 200),
);

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/products/{slug}',
    tags,
    summary: 'One published product',
    request: { params: SlugParam },
    responses: { 200: json(PublicProductSchema), ...errors(404) },
  }),
  async (c) => {
    const product = await getProduct(c.req.valid('param').slug);
    if (!product) throw new ApiError(404, 'not_found', 'We could not find that product.');
    return c.json(product, 200);
  },
);

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/lists',
    tags,
    summary: 'Coffee origins, tea grades and the buyer FAQ',
    responses: { 200: json(ListsSchema) },
  }),
  async (c) => c.json(await getLists(), 200),
);

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/settings',
    tags,
    summary: 'Contact details and social links',
    responses: { 200: json(SettingsSchema) },
  }),
  async (c) => c.json(await getPublicSettings(), 200),
);

publicRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/sitemap',
    tags,
    summary: 'Last-changed dates for sitemap.xml: website content overall, and each published product',
    responses: { 200: json(SitemapSchema) },
  }),
  async (c) => {
    const p = schema.products;
    const [[content], products] = await Promise.all([
      db.select({ at: max(schema.siteContent.updatedAt) }).from(schema.siteContent),
      db
        .select({ slug: p.slug, at: p.updatedAt })
        .from(p)
        .where(eq(p.published, true))
        .orderBy(asc(p.direction), asc(p.sortOrder), asc(p.id)),
    ]);
    return c.json(
      { content: content?.at?.toISOString() ?? null, products: products.map((r) => ({ slug: r.slug, at: r.at?.toISOString() ?? null })) },
      200,
    );
  },
);

/* ── Forms ───────────────────────────────────────────── */

const trim = (max: number) => z.string().trim().max(max);
const enquirySchema = z.object({
  intent: trim(120).min(1, 'Choose what you are interested in.'),
  product: trim(200).default(''),
  quantity: trim(120).default(''),
  name: trim(120).min(1, 'Please add your name.'),
  company: trim(160).default(''),
  email: z.email('Please enter a valid email.').max(200),
  phone: trim(60).default(''),
  country: trim(80).default(''),
  message: trim(5000).default(''),
});

const EnquiryBody = z
  .object({
    intent: z.string().optional(),
    product: z.string().optional(),
    quantity: z.string().optional(),
    name: z.string().optional(),
    company: z.string().optional(),
    email: z.string().optional(),
    phone: z.string().optional(),
    country: z.string().optional(),
    message: z.string().optional(),
    website: z.string().optional().openapi({ description: 'Spam trap: a hidden field people never fill' }),
    startedAt: z.union([z.number(), z.string()]).optional().openapi({ description: 'When the form was opened (ms since epoch)' }),
  })
  .openapi('EnquiryInput');

const ip = (headers: Headers) => clientIp(headers, env.TRUSTED_PROXY_HOPS);

publicRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/enquiries',
    tags,
    summary: 'Quote / contact form',
    description:
      'Saves the enquiry and emails the trade team (and the buyer, when automatic replies are on) after answering. ' +
      'Spam (the hidden field filled in, or a form sent within 2.5 s of opening) gets the same thanks but is not saved.',
    request: body(EnquiryBody),
    responses: { 200: json(OkMessageSchema), ...errors(422, 429) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const { contact } = await getSiteContent();
    const thanks = contact.success || 'Thanks. We have your request.';
    // Spam trap 1: a hidden field humans never fill
    if (input.website) return c.json({ ok: true as const, message: thanks }, 200);

    // Check the fields first, so a person who presses Send too early sees what is missing
    // (instead of the spam timer below answering with a false "thanks")
    const parsed = enquirySchema.safeParse(input);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[String(issue.path[0])] ??= issue.message;
      throw invalid(fields, 'Please check the highlighted fields.');
    }
    // the enquiry type must be one of those set in the admin (Contact & quote form)
    if (!contact.types.some((t) => t.label === parsed.data.intent)) {
      throw invalid({ intent: 'Choose what you are interested in.' }, 'Please check the highlighted fields.');
    }

    // Spam trap 2: a complete form sent faster than a person could type it
    const startedAt = Number(input.startedAt);
    if (startedAt && Date.now() - startedAt < 2500) return c.json({ ok: true as const, message: thanks }, 200);

    const visitor = ip(c.req.raw.headers);
    const limit = await rateLimit(`enquiry:${visitor}`, 5, 10 * 60 * 1000);
    if (!limit.ok) {
      c.header('Retry-After', String(limit.retryAfter));
      throw new ApiError(
        429,
        'rate_limited',
        `Too many requests. Please try again in ${Math.ceil(limit.retryAfter / 60)} minutes, or email us directly.`,
      );
    }

    const [row] = await db
      .insert(schema.enquiries)
      .values({
        ...parsed.data,
        email: parsed.data.email.toLowerCase(),
        ip: visitor,
        userAgent: (c.req.header('user-agent') || '').slice(0, 300),
      })
      .returning();

    // email the trade team and the buyer after the response is sent
    runInBackground(`enquiry ${row.id} emails`, async () => {
      const settings = await getSettings();
      await Promise.all([sendEnquiryAlert(row, settings.notifyEmail || settings.email), sendAutoReply(row)]);
    });

    return c.json({ ok: true as const, message: thanks }, 200);
  },
);

const SubscribeBody = z
  .object({
    email: z.string().optional(),
    source: z.string().max(40).optional(),
    website: z.string().optional().openapi({ description: 'Spam trap' }),
  })
  .openapi('SubscribeInput');

publicRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/subscribers',
    tags,
    summary: 'Newsletter sign-up',
    request: body(SubscribeBody),
    responses: { 200: json(OkMessageSchema), ...errors(422, 429) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const done = { ok: true as const, message: 'Thanks, you are subscribed.' };
    if (input.website) return c.json(done, 200);
    const parsed = z.email().max(200).safeParse(input.email?.trim());
    if (!parsed.success) throw invalid({ email: 'Please enter a valid email.' }, 'Please enter a valid email.');

    const limit = await rateLimit(`subscribe:${ip(c.req.raw.headers)}`, 5, 10 * 60 * 1000);
    if (!limit.ok) {
      c.header('Retry-After', String(limit.retryAfter));
      throw new ApiError(429, 'rate_limited', 'Too many attempts. Try again later.');
    }

    const email = parsed.data.toLowerCase();
    const existing = await db.query.subscribers.findFirst({ where: eq(schema.subscribers.email, email) });
    if (!existing) {
      await db
        .insert(schema.subscribers)
        .values({ email, source: (input.source || 'footer').slice(0, 40) })
        .onConflictDoNothing();
    } else if (existing.unsubscribedAt) {
      await db.update(schema.subscribers).set({ unsubscribedAt: null }).where(eq(schema.subscribers.id, existing.id));
    }
    return c.json(done, 200);
  },
);

/** Constant-time comparison for the shared server secret */
function sameSecret(given: string, expected: string) {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/* ── Error reports ───────────────────────────────────── */

const ReportBody = z
  .object({
    message: z.string().min(1).max(2000),
    stack: z.string().max(6000).optional(),
    detail: z.string().max(6000).optional(),
    path: z.string().max(500).optional(),
    source: z
      .enum(['browser', 'server'])
      .optional()
      .openapi({ description: '"server" only with Authorization: Bearer <REVALIDATE_SECRET>' }),
  })
  .openapi('ErrorReportInput');

publicRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/reports',
    tags,
    summary: 'Report an error seen in a browser, or on the website server',
    description: 'Shown in the admin under System. The website server reports its own errors with the shared secret.',
    request: {
      body: {
        // not "required": the JSON validator would otherwise reject text/plain bodies before the handler reads them
        required: false,
        // text/plain too: navigator.sendBeacon cannot set a JSON content type
        content: {
          'application/json': { schema: ReportBody },
          'text/plain': { schema: z.string().openapi({ description: 'The same JSON object, sent as text' }) },
        },
      },
    },
    responses: { 204: { description: 'Recorded' }, ...errors(422, 429) },
  }),
  async (c) => {
    let raw: unknown = null;
    try {
      raw = JSON.parse(await c.req.text());
    } catch {
      // handled below
    }
    const parsed = ReportBody.safeParse(raw);
    if (!parsed.success) throw invalid(fieldErrors(parsed.error), 'Please check the highlighted fields.');
    const input = parsed.data;
    const fromServer = input.source === 'server' && sameSecret(c.req.header('authorization') ?? '', `Bearer ${env.REVALIDATE_SECRET}`);
    if (!fromServer) {
      const limit = await rateLimit(`report:${ip(c.req.raw.headers)}`, 20, 10 * 60 * 1000);
      if (!limit.ok) throw new ApiError(429, 'rate_limited', 'Too many reports.');
    }
    await recordError({
      source: fromServer ? 'server' : 'browser',
      message: input.message,
      detail: input.detail ?? input.stack ?? '',
      path: input.path ?? '',
    });
    return c.body(null, 204);
  },
);
