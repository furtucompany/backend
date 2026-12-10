import { randomBytes } from 'node:crypto';
import { createRoute, z } from '@hono/zod-openapi';
import { eq } from 'drizzle-orm';
import { BLOCKS, BUILT_IN_ORDER, blockAnchor, blockByType, blockFields, blockName, slugAnchor } from '../../content/blocks';
import { defaults } from '../../content/defaults';
import { clean, type Field } from '../../content/fields';
import { SECTION_ANCHORS } from '../../content/links';
import { SECTIONS, sectionByKey } from '../../content/sections';
import { isSectionOn } from '../../content/visibility';
import { db, schema } from '../../db';
import { logActivity } from '../../lib/activity';
import { ApiError } from '../../lib/errors';
import type { AuthEnv } from '../../middleware/auth';
import { body, errors, json, router } from '../../openapi/route';
import {
  BlockIdParam,
  ContentPagesSchema,
  DefinitionsSchema,
  LayoutResultSchema,
  LinkGroupSchema,
  SavedSectionSchema,
  SectionDetailSchema,
  SectionKeyParam,
} from '../../openapi/schemas';
import { BLOCK_BASE, allContentRows, mergeContent, mergePage, toBlock } from '../../services/data';
import { getLinkOptions } from '../../services/link-options';
import { revalidateWeb, TAGS } from '../../services/revalidate';

/**
 * Website content: the built-in sections (hero, coffee, footer…), the sections staff add to the home
 * page ("blocks", stored as `block:<id>` rows) and the home-page order (the `layout` row).
 * Every save is validated against the field definitions in src/content and goes live at once.
 */
export const adminContentRoutes = router<AuthEnv>();
const tags = ['Admin · Website content'];
const security = [{ StaffSession: [] }];

/** Sections shown on every page (not part of the home-page order) */
const EVERY_PAGE = ['navigation', 'footer', 'general', 'seo', 'notFound'];

// ids already used on the home page, which an added section may not take as its link name
const RESERVED = new Set([...Object.values(SECTION_ANCHORS).flat(), 'top', 'hero', 'contact', 'samples', 'quote', 'nav', 'sheet', 'flyout', 'prods', 'main']);

const fail = (message: string, status: 404 | 409 | 422 = 422) =>
  new ApiError(status, status === 404 ? 'not_found' : status === 409 ? 'conflict' : 'validation_failed', message);

const upsert = (key: string, data: Record<string, unknown>) =>
  db
    .insert(schema.siteContent)
    .values({ key, data, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.siteContent.key, set: { data, updatedAt: new Date() } });
const saveOrder = (order: string[]) => upsert('layout', { order });
const blockId = (key: string) => (key.startsWith('block:') ? key.slice(6) : null);
const changed = () => revalidateWeb(TAGS.content);

/** The fields and starting values for a built-in section ("hero") or an added one ("block:ab12cd34") */
async function describe(key: string): Promise<{ title: string; fields: Field[]; base: Record<string, unknown>; type?: string } | null> {
  const id = blockId(key);
  if (!id) {
    const s = sectionByKey(key);
    return s ? { title: s.title, fields: s.fields, base: (defaults as Record<string, unknown>)[key] as Record<string, unknown> } : null;
  }
  const row = await db.query.siteContent.findFirst({ where: eq(schema.siteContent.key, key) });
  const def = blockByType(String((row?.data as { type?: unknown })?.type ?? ''));
  if (!row || !def) return null;
  const b = toBlock(id, row.data);
  return { title: b ? blockName(b) : def.title, fields: blockFields(def), base: { ...BLOCK_BASE, ...def.start }, type: def.type };
}

/* ── Reading ─────────────────────────────────────────── */

adminContentRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/content/definitions',
    tags,
    security,
    summary: 'Every section and kind of added section, with its fields (the admin builds its forms from these)',
    responses: { 200: json(DefinitionsSchema), ...errors(401) },
  }),
  (c) =>
    c.json(
      {
        sections: SECTIONS,
        blocks: BLOCKS.map((b) => ({ type: b.type, title: b.title, description: b.description, fields: blockFields(b), start: b.start })),
        builtInOrder: BUILT_IN_ORDER,
        everyPage: EVERY_PAGE,
      } as never,
      200,
    ),
);

adminContentRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/content/pages',
    tags,
    security,
    summary: 'The Website content overview: fixed sections, the home-page order and the every-page sections',
    responses: { 200: json(ContentPagesSchema), ...errors(401) },
  }),
  async (c) => {
    const rows = await allContentRows();
    const saved = Object.fromEntries(rows.map((r) => [r.key, r]));
    const content = mergeContent(Object.fromEntries(rows.map((r) => [r.key, r.data])));
    const page = mergePage(rows);
    const updatedAt = (key: string) => saved[key]?.updatedAt.toISOString() ?? null;

    const builtIn = (key: string) => {
      const s = SECTIONS.find((x) => x.key === key)!;
      return {
        key,
        title: s.title,
        sub: s.description,
        added: false,
        visible: !s.hideable || isSectionOn(content, key),
        hideable: !!s.hideable,
        anchor: s.anchor ?? '',
        updatedAt: updatedAt(key),
      };
    };
    const order = page.order.map((key) => {
      const b = page.blocks[key];
      if (!b) return builtIn(key);
      return {
        key,
        title: blockName(b),
        sub: `${blockByType(b.type)?.title ?? 'Section'} · /#${blockAnchor(b)}`,
        added: true,
        visible: b.visible,
        hideable: true,
        anchor: blockAnchor(b),
        updatedAt: updatedAt(`block:${key}`),
      };
    });
    return c.json(
      {
        fixed: [builtIn('hero'), builtIn('announcement')],
        order,
        everyPage: EVERY_PAGE.filter((k) => sectionByKey(k)).map(builtIn),
        blockTypes: BLOCKS.map((b) => ({ type: b.type, title: b.title, description: b.description })),
      },
      200,
    );
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/content/link-options',
    tags,
    security,
    summary: 'Places a link or button can go to (for link pickers)',
    responses: { 200: json(z.array(LinkGroupSchema)), ...errors(401) },
  }),
  async (c) => c.json(await getLinkOptions(), 200),
);

adminContentRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/content/sections/{key}',
    tags,
    security,
    summary: 'One built-in section: its fields and current content (defaults filled in)',
    request: { params: SectionKeyParam },
    responses: { 200: json(SectionDetailSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const { key } = c.req.valid('param');
    const section = sectionByKey(key);
    if (!section) throw fail('This section does not exist.', 404);
    const [row, links] = await Promise.all([db.query.siteContent.findFirst({ where: eq(schema.siteContent.key, key) }), getLinkOptions()]);
    const base = (defaults as Record<string, unknown>)[key];
    return c.json(
      {
        key,
        title: section.title,
        description: section.description,
        anchor: section.anchor ?? '',
        fields: section.fields as unknown as Record<string, string>[],
        value: clean(section.fields, row?.data ?? base, base),
        updatedAt: row?.updatedAt.toISOString() ?? null,
        links,
      },
      200,
    );
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/content/blocks/{id}',
    tags,
    security,
    summary: 'One section added in the admin: its fields and content',
    request: { params: BlockIdParam },
    responses: { 200: json(SectionDetailSchema), ...errors(401, 404) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const [row, links] = await Promise.all([db.query.siteContent.findFirst({ where: eq(schema.siteContent.key, `block:${id}`) }), getLinkOptions()]);
    const block = row && toBlock(id, row.data);
    const def = block && blockByType(block.type);
    if (!row || !block || !def) throw fail('This section no longer exists. It may have been deleted.', 404);
    const { id: _id, ...value } = block;
    void _id;
    return c.json(
      {
        key: `block:${id}`,
        title: blockName(block),
        description: `${def.title} section: ${def.description.charAt(0).toLowerCase() + def.description.slice(1)}`,
        anchor: blockAnchor(block),
        kind: def.type,
        fields: blockFields(def) as unknown as Record<string, string>[],
        value,
        updatedAt: row.updatedAt.toISOString(),
        links,
      },
      200,
    );
  },
);

/* ── Saving ──────────────────────────────────────────── */

const DataBody = z.object({ data: z.record(z.string(), z.unknown()) }).openapi('SectionInput');

/** Saves one section of the website (built-in key or "block:<id>") */
async function saveSection(user: AuthEnv['Variables']['user'], key: string, input: unknown) {
  const section = await describe(key);
  if (!section) throw fail('This section no longer exists. It may have been deleted.', 404);
  if (JSON.stringify(input ?? null).length > 200_000) throw fail('That is too much content for one section.');

  // keep only what the fields allow; anything missing falls back to the default
  const data = clean(section.fields, input, section.base);
  if (key === 'contact' && !(data.types as { label: string }[]).some((t) => t.label)) throw fail('Keep at least one enquiry type, so buyers can send the form.');
  if (key === 'contact') data.types = (data.types as { label: string }[]).filter((t) => t.label);
  if (key === 'general' && !data.brand) throw fail('The short name cannot be empty.');
  if (key === 'navigation' && !(data.items as unknown[]).length) throw fail('Keep at least one item in the top menu.');

  const id = blockId(key);
  if (id) {
    data.type = section.type;
    data.anchor = slugAnchor(String(data.anchor ?? ''));
    if (data.anchor) {
      if (RESERVED.has(String(data.anchor))) throw fail(`The link name "${data.anchor}" is already used by a built-in section. Choose another.`);
      const page = mergePage(await allContentRows());
      const clash = Object.values(page.blocks).find((b) => b.id !== id && b.anchor === data.anchor);
      if (clash) throw fail(`The link name "${data.anchor}" is already used by "${blockName(clash)}". Choose another.`);
    }
  }

  await upsert(key, data);
  changed();
  await logActivity(user, 'Edited website content', section.title);
  return { ok: true as const, message: 'Saved. The website is updated.', data };
}

adminContentRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/content/sections/{key}',
    tags,
    security,
    summary: 'Save a built-in section',
    description: 'Only what the fields allow is kept; the cleaned content comes back as `data`.',
    request: { params: SectionKeyParam, ...body(DataBody) },
    responses: { 200: json(SavedSectionSchema), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const { key } = c.req.valid('param');
    if (!sectionByKey(key)) throw fail('This section does not exist.', 404);
    return c.json(await saveSection(c.var.user, key, c.req.valid('json').data), 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/content/blocks/{id}',
    tags,
    security,
    summary: 'Save a section added in the admin',
    request: { params: BlockIdParam, ...body(DataBody) },
    responses: { 200: json(SavedSectionSchema), ...errors(401, 403, 404, 422) },
  }),
  async (c) => c.json(await saveSection(c.var.user, `block:${c.req.valid('param').id}`, c.req.valid('json').data), 200),
);

adminContentRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/content/sections/{key}/reset',
    tags,
    security,
    summary: 'Put a built-in section back to the text and photos the website started with',
    request: { params: SectionKeyParam },
    responses: { 200: json(SavedSectionSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const { key } = c.req.valid('param');
    const section = sectionByKey(key);
    if (!section) throw fail('Only built-in sections can be restored.', 404);
    await db.delete(schema.siteContent).where(eq(schema.siteContent.key, key));
    changed();
    await logActivity(c.var.user, 'Reset website content', section.title);
    const base = (defaults as Record<string, unknown>)[key];
    return c.json({ ok: true as const, message: 'Restored the original content.', data: clean(section.fields, base, base) }, 200);
  },
);

/* ── Home-page layout ────────────────────────────────── */

const OrderBody = z.object({ order: z.array(z.string()).max(200) }).openapi('LayoutInput');

adminContentRoutes.openapi(
  createRoute({
    method: 'put',
    path: '/content/layout',
    tags,
    security,
    summary: 'Save the order of the home-page sections',
    description: 'Must contain every section exactly once (409 if the page changed in another window).',
    request: body(OrderBody),
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403, 409, 422) },
  }),
  async (c) => {
    const page = mergePage(await allContentRows());
    const known = new Set(page.order);
    const next = [...new Set(c.req.valid('json').order.filter((k) => known.has(k)))];
    if (next.length !== known.size) throw fail('The page changed in another window. Reload and try again.', 409);
    await saveOrder(next);
    changed();
    await logActivity(c.var.user, 'Reordered the home page');
    return c.json({ ok: true as const, message: 'Order saved.' }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/content/layout/reset',
    tags,
    security,
    summary: 'Put the home page back in its original order (added sections move to just before Contact)',
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403) },
  }),
  async (c) => {
    const page = mergePage(await allContentRows());
    const added = page.order.filter((k) => !BUILT_IN_ORDER.includes(k));
    const order = [...BUILT_IN_ORDER];
    order.splice(order.indexOf('contact'), 0, ...added);
    await saveOrder(order);
    changed();
    await logActivity(c.var.user, 'Reset the home page order');
    return c.json({ ok: true as const, message: 'Original order restored.' }, 200);
  },
);

const VisibleBody = z
  .object({
    key: z.string().max(60).openapi({ description: 'A built-in section key, "block:<id>", or the id of an added section' }),
    visible: z.boolean(),
  })
  .openapi('VisibilityInput');

adminContentRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/content/visibility',
    tags,
    security,
    summary: 'Show or hide a home-page section',
    request: body(VisibleBody),
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403, 404, 422) },
  }),
  async (c) => {
    const input = c.req.valid('json');
    const key = /^[a-f0-9]{8}$/.test(input.key) ? `block:${input.key}` : input.key;
    const section = await describe(key);
    if (!section) throw fail('This section no longer exists.', 404);
    if (!blockId(key) && !sectionByKey(key)?.hideable) throw fail('This section cannot be hidden.');
    const row = await db.query.siteContent.findFirst({ where: eq(schema.siteContent.key, key) });
    const data = clean(section.fields, row?.data ?? section.base, section.base);
    data.visible = input.visible;
    if (section.type) data.type = section.type;
    await upsert(key, data);
    changed();
    await logActivity(c.var.user, input.visible ? 'Showed a section' : 'Hid a section', section.title);
    return c.json({ ok: true as const, message: input.visible ? 'Showing on the website.' : 'Hidden from the website.' }, 200);
  },
);

/* ── Added sections ──────────────────────────────────── */

const AddBody = z
  .object({ type: z.string().max(40), after: z.string().max(60).optional().openapi({ description: 'Place it after this section (default: before Contact)' }) })
  .openapi('AddBlockInput');

adminContentRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/content/blocks',
    tags,
    security,
    summary: 'Add a section to the home page (it starts hidden)',
    request: body(AddBody),
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403, 422) },
  }),
  async (c) => {
    const { type, after } = c.req.valid('json');
    const def = blockByType(type);
    if (!def) throw fail('Unknown kind of section.');
    const page = mergePage(await allContentRows());
    if (Object.keys(page.blocks).length >= 40) throw fail('The home page already has 40 added sections.');

    const id = randomBytes(4).toString('hex');
    // starts hidden, so half-written sections never reach visitors
    await upsert(`block:${id}`, { ...clean(blockFields(def), def.start, { ...BLOCK_BASE, ...def.start }), visible: false, type: def.type });
    const order = [...page.order];
    const at = after && order.includes(after) ? order.indexOf(after) + 1 : order.includes('contact') ? order.indexOf('contact') : order.length;
    order.splice(at, 0, id);
    await saveOrder(order);
    changed();
    await logActivity(c.var.user, 'Added a section', def.title);
    return c.json({ ok: true as const, message: 'Section added, hidden until you switch it on.', id }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/content/blocks/{id}/duplicate',
    tags,
    security,
    summary: 'Copy an added section, placing the copy right after it (hidden)',
    request: { params: BlockIdParam },
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const page = mergePage(await allContentRows());
    const b = page.blocks[id];
    if (!b) throw fail('This section no longer exists.', 404);
    const copy = randomBytes(4).toString('hex');
    const { id: _old, ...data } = b;
    void _old;
    await upsert(`block:${copy}`, { ...data, anchor: '', visible: false, name: `${blockName(b)} (copy)`.slice(0, 60) });
    const order = [...page.order];
    order.splice(order.indexOf(id) + 1, 0, copy);
    await saveOrder(order);
    changed();
    await logActivity(c.var.user, 'Duplicated a section', blockName(b));
    return c.json({ ok: true as const, message: 'Copy added below, hidden. Edit it, then show it.', id: copy }, 200);
  },
);

adminContentRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/content/blocks/{id}',
    tags,
    security,
    summary: 'Delete a section added in the admin (built-in sections can only be hidden)',
    request: { params: BlockIdParam },
    responses: { 200: json(LayoutResultSchema), ...errors(401, 403, 404) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const page = mergePage(await allContentRows());
    const b = page.blocks[id];
    if (!b) throw fail('This section no longer exists.', 404);
    await db.delete(schema.siteContent).where(eq(schema.siteContent.key, `block:${id}`));
    await saveOrder(page.order.filter((k) => k !== id));
    changed();
    await logActivity(c.var.user, 'Deleted a section', blockName(b));
    return c.json({ ok: true as const, message: 'Section deleted.' }, 200);
  },
);
