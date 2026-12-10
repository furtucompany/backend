import { and, asc, eq } from 'drizzle-orm';
import { BUILT_IN_ORDER, blockByType, blockFields, type Block } from '../content/blocks';
import { defaults, type SiteContent } from '../content/defaults';
import { clean } from '../content/fields';
import { SECTIONS } from '../content/sections';
import { db, schema } from '../db';
import { seedSettings } from '../db/seed-data';

/*
 * Reads shared by the public API and the admin. They return exactly the shapes the website's
 * components were written against (the original app's src/lib/data.ts), so the site keeps working.
 * The website caches these responses and refreshes them when the API calls /api/revalidate.
 */

export type PublicProduct = {
  id: number;
  slug: string;
  name: string;
  direction: 'export' | 'import';
  category: string;
  summary: string;
  description: string;
  image: string;
  imageAlt: string;
  specs: { label: string; value: string }[];
};

const productColumns = {
  id: schema.products.id,
  slug: schema.products.slug,
  name: schema.products.name,
  direction: schema.products.direction,
  category: schema.products.category,
  summary: schema.products.summary,
  description: schema.products.description,
  image: schema.products.image,
  imageAlt: schema.products.imageAlt,
  specs: schema.products.specs,
};

export async function getProducts(): Promise<PublicProduct[]> {
  return db
    .select(productColumns)
    .from(schema.products)
    .where(eq(schema.products.published, true))
    .orderBy(asc(schema.products.direction), asc(schema.products.sortOrder), asc(schema.products.id));
}

export async function getProduct(slug: string): Promise<PublicProduct | null> {
  const rows = await db
    .select(productColumns)
    .from(schema.products)
    .where(and(eq(schema.products.slug, slug), eq(schema.products.published, true)))
    .limit(1);
  return rows[0] ?? null;
}

/** Coffee origins, tea grades and the published FAQ */
export async function getLists() {
  const [origins, teaGrades, faqs] = await Promise.all([
    db.select().from(schema.origins).orderBy(asc(schema.origins.sortOrder), asc(schema.origins.id)),
    db.select().from(schema.teaGrades).orderBy(asc(schema.teaGrades.sortOrder), asc(schema.teaGrades.id)),
    db.select().from(schema.faqs).where(eq(schema.faqs.published, true)).orderBy(asc(schema.faqs.sortOrder), asc(schema.faqs.id)),
  ]);
  return {
    origins,
    teaExport: teaGrades.filter((t) => t.direction === 'export'),
    teaImport: teaGrades.filter((t) => t.direction === 'import'),
    faqs,
  };
}

export type SiteSettings = typeof seedSettings;
/** Settings the website may show. notifyEmail (where enquiry alerts go) stays private. */
export const PUBLIC_SETTING_KEYS = Object.keys(seedSettings).filter((k) => k !== 'notifyEmail');

/** Contact details and social links (the keys of seedSettings), saved values over the starting ones */
export async function getSettings(): Promise<SiteSettings> {
  const rows = await db.select().from(schema.settings);
  const out = { ...seedSettings };
  for (const r of rows) if (r.key in out) out[r.key as keyof SiteSettings] = r.value;
  return out;
}

export async function getPublicSettings(): Promise<Record<string, string>> {
  const all = await getSettings();
  return Object.fromEntries(PUBLIC_SETTING_KEYS.map((k) => [k, all[k] ?? '']));
}

/** Saved section content laid over the defaults, validated against the section definitions */
export function mergeContent(saved: Record<string, unknown>): SiteContent {
  const out: Record<string, unknown> = {};
  const base = defaults as Record<string, unknown>;
  for (const s of SECTIONS) out[s.key] = clean(s.fields, saved[s.key] ?? base[s.key], base[s.key]);
  return out as SiteContent;
}

/** The home page: which sections show in what order, and the sections added in the admin */
export type PageLayout = { order: string[]; blocks: Record<string, Block> };
export type Site = SiteContent & { page: PageLayout };

export const BLOCK_BASE = { visible: true, name: '', anchor: '', background: 'white' };

/** Reads one added section, or null if its kind no longer exists */
export function toBlock(id: string, data: unknown): Block | null {
  const def = blockByType(String((data as { type?: unknown })?.type ?? ''));
  if (!def) return null;
  return { ...clean(blockFields(def), data, { ...BLOCK_BASE, ...def.start }), id, type: def.type } as Block;
}

/** Builds the page layout from the saved rows; anything unknown is dropped, anything missing is added */
export function mergePage(rows: { key: string; data: unknown }[]): PageLayout {
  const blocks: Record<string, Block> = {};
  for (const r of rows) {
    if (!r.key.startsWith('block:')) continue;
    const b = toBlock(r.key.slice(6), r.data);
    if (b) blocks[b.id] = b;
  }
  const saved = (rows.find((r) => r.key === 'layout')?.data as { order?: unknown })?.order;
  const known = new Set([...BUILT_IN_ORDER, ...Object.keys(blocks)]);
  const order = [...new Set(Array.isArray(saved) ? saved.filter((k): k is string => typeof k === 'string' && known.has(k)) : [])];
  const beforeContact = () => (order.includes('contact') ? order.indexOf('contact') : order.length);
  for (const k of BUILT_IN_ORDER) if (!order.includes(k)) order.splice(k === 'contact' ? order.length : beforeContact(), 0, k);
  for (const k of Object.keys(blocks)) if (!order.includes(k)) order.splice(beforeContact(), 0, k);
  return { order, blocks };
}

export const allContentRows = () => db.select().from(schema.siteContent);

/** All the editable page text, photos and lists (see src/content) */
export async function getSiteContent(): Promise<Site> {
  const rows = await allContentRows();
  return { ...mergeContent(Object.fromEntries(rows.map((r) => [r.key, r.data]))), page: mergePage(rows) };
}
