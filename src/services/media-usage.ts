import { blockName } from '../content/blocks';
import { getUploadBase } from '../content/fields';
import { SECTIONS } from '../content/sections';
import { db, schema } from '../db';
import { mergeContent, mergePage } from './data';

/** Where each photo is used: "Product: White sesame", "Page: Coffee"… */
export async function mediaUsage(): Promise<Map<string, string[]>> {
  const [products, rows] = await Promise.all([
    db.select({ name: schema.products.name, image: schema.products.image }).from(schema.products),
    db.select().from(schema.siteContent),
  ]);
  const usage = new Map<string, string[]>();
  const add = (url: string, where: string) => {
    if (!url) return;
    const list = usage.get(url) ?? [];
    if (!list.includes(where)) list.push(where);
    usage.set(url, list);
  };
  for (const p of products) add(p.image, `Product: ${p.name}`);

  // walk the live page content (saved sections laid over the defaults) looking for photo addresses
  const base = getUploadBase();
  const isPhoto = (v: string) => v.startsWith('/images/') || (!!base && v.startsWith(`${base}/`));
  const content = mergeContent(Object.fromEntries(rows.map((r) => [r.key, r.data]))) as unknown as Record<string, unknown>;
  const walk = (v: unknown, where: string) => {
    if (typeof v === 'string') {
      if (isPhoto(v)) add(v, where);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, where));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, where));
  };
  for (const s of SECTIONS) walk(content[s.key], `Page: ${s.title}`);
  for (const b of Object.values(mergePage(rows).blocks)) walk(b, `Page: ${blockName(b)}`);
  return usage;
}
