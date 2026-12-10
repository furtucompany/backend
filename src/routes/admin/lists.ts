import { createRoute, z } from '@hono/zod-openapi';
import { asc } from 'drizzle-orm';
import { db, schema } from '../../db';
import { logActivity } from '../../lib/activity';
import { invalid } from '../../lib/errors';
import type { AuthEnv } from '../../middleware/auth';
import { body, errors, json, router } from '../../openapi/route';
import { AdminListsSchema, OkMessageSchema } from '../../openapi/schemas';
import { revalidateWeb, TAGS } from '../../services/revalidate';

/** Coffee origins, tea grades and the buyer FAQ: each list is saved as a whole, in the order given. */
export const adminListRoutes = router<AuthEnv>();
const tags = ['Admin · Origins, tea & FAQ'];
const security = [{ StaffSession: [] }];

const s = (max: number) => z.string().trim().max(max);
const lists = {
  origins: z.array(z.object({ name: s(60).min(1, 'Name is required'), process: s(60), altitude: s(60), grades: s(60), profile: s(120) })).max(50),
  teaGrades: z.array(z.object({ direction: z.enum(['export', 'import']), grade: s(60).min(1, 'Grade is required'), type: s(80), bestFor: s(120) })).max(60),
  faqs: z.array(z.object({ question: s(200).min(1, 'Question is required'), answer: s(2000).min(1, 'Answer is required'), published: z.boolean() })).max(60),
};
const LIST_NAMES = { origins: 'Coffee origins', teaGrades: 'Tea grades', faqs: 'Buyer FAQ' };

adminListRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/lists',
    tags,
    security,
    summary: 'All three lists, including unpublished questions',
    responses: { 200: json(AdminListsSchema), ...errors(401) },
  }),
  async (c) => {
    const [origins, teaGrades, faqs] = await Promise.all([
      db.select().from(schema.origins).orderBy(asc(schema.origins.sortOrder), asc(schema.origins.id)),
      db.select().from(schema.teaGrades).orderBy(asc(schema.teaGrades.direction), asc(schema.teaGrades.sortOrder), asc(schema.teaGrades.id)),
      db.select().from(schema.faqs).orderBy(asc(schema.faqs.sortOrder), asc(schema.faqs.id)),
    ]);
    return c.json({ origins, teaGrades, faqs }, 200);
  },
);

const ListBody = z
  .object({ rows: z.array(z.record(z.string(), z.unknown())).openapi({ description: 'The whole list, in order (without ids)' }) })
  .openapi('ListInput');

adminListRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/lists/{kind}',
    tags,
    security,
    summary: 'Save a whole list',
    request: { params: z.object({ kind: z.enum(['origins', 'teaGrades', 'faqs']).openapi({ param: { name: 'kind', in: 'path' } }) }), ...body(ListBody) },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const { kind } = c.req.valid('param');
    const parsed = lists[kind].safeParse(c.req.valid('json').rows);
    if (!parsed.success) throw invalid({ rows: parsed.error.issues[0].message }, parsed.error.issues[0].message);
    const table = { origins: schema.origins, teaGrades: schema.teaGrades, faqs: schema.faqs }[kind];
    const values = (parsed.data as object[]).map((r, i) => ({ ...r, sortOrder: i }));
    await db.transaction(async (tx) => {
      await tx.delete(table);
      if (values.length) await tx.insert(table).values(values as never);
    });
    revalidateWeb(TAGS.content);
    await logActivity(c.var.user, 'Edited list', LIST_NAMES[kind]);
    return c.json({ ok: true as const, message: `Saved ${values.length} rows. The website is updated.` }, 200);
  },
);
