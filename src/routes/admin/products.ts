import { createRoute, z } from '@hono/zod-openapi';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { isSafeImage } from '../../content/fields';
import { db, schema } from '../../db';
import { logActivity } from '../../lib/activity';
import { ApiError, invalid } from '../../lib/errors';
import { plain } from '../../lib/plain';
import { slugify } from '../../lib/utils';
import { fieldErrors } from '../../lib/validation';
import type { AuthEnv, CurrentUser } from '../../middleware/auth';
import { body, errors, json, router } from '../../openapi/route';
import { AdminProductSchema, DirectionSchema, IdParam, OkMessageSchema, ProductInputSchema } from '../../openapi/schemas';
import { revalidateWeb, TAGS } from '../../services/revalidate';

export const adminProductRoutes = router<AuthEnv>();
const tags = ['Admin · Products'];
const security = [{ StaffSession: [] }];

const specSchema = z.array(z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(200) })).max(30);

const productSchema = z.object({
  name: z.string().trim().min(2, 'Add a product name.').max(120),
  slug: z.string().trim().max(80).optional(),
  direction: z.enum(['export', 'import']),
  category: z.string().trim().min(2, 'Add a category.').max(40),
  summary: z.string().trim().max(240).default(''),
  description: z.string().trim().max(5000).default(''),
  imageAlt: z.string().trim().max(160).default(''),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  published: z.boolean(),
});

const find = async (id: number) => {
  const row = await db.query.products.findFirst({ where: eq(schema.products.id, id) });
  if (!row) throw new ApiError(404, 'not_found', 'This product no longer exists.');
  return row;
};

adminProductRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/products',
    tags,
    security,
    summary: 'Every product (published or not), in catalog order',
    request: { query: z.object({ dir: DirectionSchema.optional().openapi({ param: { name: 'dir', in: 'query' } }) }) },
    responses: { 200: json(z.array(AdminProductSchema)), ...errors(401) },
  }),
  async (c) => {
    const { dir } = c.req.valid('query');
    const p = schema.products;
    const rows = await db
      .select()
      .from(p)
      .where(dir ? eq(p.direction, dir) : undefined)
      .orderBy(asc(p.direction), asc(p.sortOrder), asc(p.id));
    return c.json(plain(rows), 200);
  },
);

adminProductRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/products/categories',
    tags,
    security,
    summary: 'Categories already in use, for the product form',
    responses: { 200: json(z.array(z.string())), ...errors(401) },
  }),
  async (c) => {
    const rows = await db.selectDistinct({ c: schema.products.category }).from(schema.products);
    return c.json(rows.map((r) => r.c).sort(), 200);
  },
);

adminProductRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/products/{id}',
    tags,
    security,
    summary: 'One product',
    request: { params: IdParam },
    responses: { 200: json(AdminProductSchema), ...errors(401, 404) },
  }),
  async (c) => c.json(plain(await find(c.req.valid('param').id)), 200),
);

/** Validates and saves a product (new when id is null). Same rules and messages as the original admin. */
async function save(user: CurrentUser, id: number | null, input: z.infer<typeof ProductInputSchema>) {
  const parsed = productSchema.safeParse({ ...input, slug: input.slug || undefined, sortOrder: input.sortOrder || 0 });
  if (!parsed.success) throw invalid(fieldErrors(parsed.error));

  let specs: z.infer<typeof specSchema>;
  try {
    // rows left without a value (e.g. the starter "HS code" row) are simply skipped
    specs = specSchema.parse((input.specs ?? []).filter((s) => s.value?.trim()));
  } catch {
    throw invalid({ specs: 'Add a label to every row that has a value.' }, 'Each specification with a value also needs a label.');
  }

  const data = parsed.data;
  const slug = slugify(data.slug || data.name);
  if (!slug) throw invalid({ slug: 'Use letters or numbers.' });
  const clash = await db.query.products.findFirst({
    where: id ? and(eq(schema.products.slug, slug), ne(schema.products.id, id)) : eq(schema.products.slug, slug),
  });
  if (clash) throw invalid({ slug: 'Another product already uses this address.' });
  if (id) await find(id);

  // the photo is chosen from the media library, so only a library address is accepted
  const image = (input.image ?? '').trim();
  if (image && !isSafeImage(image)) throw invalid({ image: 'Choose the photo from the media library.' }, 'Choose the photo from the media library.');

  const values = { ...data, slug, specs, image, updatedAt: new Date() };
  let row;
  if (id) [row] = await db.update(schema.products).set(values).where(eq(schema.products.id, id)).returning();
  else [row] = await db.insert(schema.products).values(values).returning();
  revalidateWeb(TAGS.products);
  await logActivity(user, id ? 'Edited product' : 'Added product', data.name);
  return row;
}

const SavedProduct = z.object({ ok: z.literal(true), message: z.string(), product: AdminProductSchema }).openapi('SavedProduct');

adminProductRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/products',
    tags,
    security,
    summary: 'Add a product',
    request: body(ProductInputSchema),
    responses: { 200: json(SavedProduct), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const row = await save(c.var.user, null, c.req.valid('json'));
    return c.json({ ok: true as const, message: 'Product added. The website is updated.', product: plain(row) }, 200);
  },
);

adminProductRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/products/{id}',
    tags,
    security,
    summary: 'Save a product',
    request: { params: IdParam, ...body(ProductInputSchema) },
    responses: { 200: json(SavedProduct), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const row = await save(c.var.user, c.req.valid('param').id, c.req.valid('json'));
    return c.json({ ok: true as const, message: 'Saved. The website is updated.', product: plain(row) }, 200);
  },
);

adminProductRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/products/{id}',
    tags,
    security,
    summary: 'Delete a product',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const [row] = await db.delete(schema.products).where(eq(schema.products.id, c.req.valid('param').id)).returning();
    if (!row) throw new ApiError(404, 'not_found', 'This product no longer exists.');
    revalidateWeb(TAGS.products);
    await logActivity(c.var.user, 'Deleted product', row.name);
    return c.json({ ok: true as const, message: 'Product deleted.' }, 200);
  },
);

adminProductRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/products/{id}/toggle',
    tags,
    security,
    summary: 'Publish or hide a product',
    request: { params: IdParam },
    responses: { 200: json(AdminProductSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const [row] = await db
      .update(schema.products)
      .set({ published: sql`not ${schema.products.published}`, updatedAt: new Date() })
      .where(eq(schema.products.id, c.req.valid('param').id))
      .returning();
    if (!row) throw new ApiError(404, 'not_found', 'This product no longer exists.');
    revalidateWeb(TAGS.products);
    await logActivity(c.var.user, row.published ? 'Published product' : 'Hid product', row.name);
    return c.json(plain(row), 200);
  },
);
