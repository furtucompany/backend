import { createRoute } from '@hono/zod-openapi';
import { count, desc, eq, gte, isNull } from 'drizzle-orm';
import { db, schema } from '../../db';
import { plain } from '../../lib/plain';
import { requireUser, type AuthEnv } from '../../middleware/auth';
import { errors, json, router } from '../../openapi/route';
import { DashboardSchema } from '../../openapi/schemas';
import { adminContentRoutes } from './content';
import { adminEnquiryRoutes } from './enquiries';
import { adminListRoutes } from './lists';
import { adminMediaRoutes } from './media';
import { adminProductRoutes } from './products';
import { adminSystemRoutes } from './system';

/**
 * Everything under /v1/admin needs a staff session cookie (see /v1/auth/login).
 * Editors can do everyday work; administrators can also manage users, settings, email,
 * the system page and backups, and delete enquiries and subscribers (the same split as before).
 */
export const adminRoutes = router<AuthEnv>();
adminRoutes.use('*', requireUser);

adminRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/dashboard',
    tags: ['Admin · Dashboard'],
    security: [{ StaffSession: [] }],
    summary: 'Figures and the latest enquiries for the admin home page',
    responses: { 200: json(DashboardSchema), ...errors(401) },
  }),
  async (c) => {
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const e = schema.enquiries;
    const [[fresh], [month], [published], [subs], recent, byIntent] = await Promise.all([
      db.select({ n: count() }).from(e).where(eq(e.status, 'new')),
      db.select({ n: count() }).from(e).where(gte(e.createdAt, monthAgo)),
      db.select({ n: count() }).from(schema.products).where(eq(schema.products.published, true)),
      db.select({ n: count() }).from(schema.subscribers).where(isNull(schema.subscribers.unsubscribedAt)),
      db.select().from(e).orderBy(desc(e.createdAt)).limit(8),
      db.select({ intent: e.intent, n: count() }).from(e).where(gte(e.createdAt, monthAgo)).groupBy(e.intent).orderBy(desc(count())),
    ]);
    return c.json(
      {
        newEnquiries: fresh.n,
        enquiriesThisMonth: month.n,
        publishedProducts: published.n,
        activeSubscribers: subs.n,
        recent: plain(recent),
        byIntent,
      },
      200,
    );
  },
);

adminRoutes.route('/', adminProductRoutes);
adminRoutes.route('/', adminListRoutes);
adminRoutes.route('/', adminContentRoutes);
adminRoutes.route('/', adminMediaRoutes);
adminRoutes.route('/', adminEnquiryRoutes);
adminRoutes.route('/', adminSystemRoutes);
