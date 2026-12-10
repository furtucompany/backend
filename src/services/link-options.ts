import { blockAnchor, blockName } from '../content/blocks';
import { ENQUIRY_USES } from '../content/links';
import { db, schema } from '../db';
import { mergePage } from './data';

export type LinkOption = { value: string; label: string };
export type LinkGroup = { label: string; options: LinkOption[] };

/** The places a link or button can go to, for the link pickers in Website content */
export async function getLinkOptions(): Promise<LinkGroup[]> {
  const [products, rows] = await Promise.all([
    db
      .select({ name: schema.products.name, slug: schema.products.slug, category: schema.products.category, published: schema.products.published })
      .from(schema.products),
    db.select().from(schema.siteContent),
  ]);
  const page = mergePage(rows);
  const added = page.order.filter((k) => page.blocks[k]).map((k) => page.blocks[k]);
  const categories = [...new Set(products.map((p) => p.category))].sort();
  const opts = (pairs: string[][]) => pairs.map(([value, label]) => ({ value, label }));

  return [
    {
      // each opens its own page (with a page transition); see src/content/pages.ts
      label: 'Page',
      options: opts([
        ['#top', 'Home page'],
        ['#coffee', 'Coffee page'],
        ['#tea', 'Tea page'],
        ['#food', 'Food page'],
        ['#products', 'Products page'],
        ['#logistics', 'Seasons & logistics page'],
        ['#quality', 'Quality & compliance page'],
        ['#company', 'Company page'],
        ['#faq', 'Buyer FAQ page'],
        ['#contact', 'Contact page'],
      ]),
    },
    {
      label: 'Part of a page',
      options: opts([
        ['#trade', 'Home: What we do'],
        ['#samples', 'Home: Samples banner'],
        ['#origins', 'Coffee: origins table'],
        ['#food-export', 'Food: export'],
        ['#food-import', 'Food: import'],
        ['#supply', 'Food: supplier call'],
        ['#calendar', 'Logistics: export calendar'],
      ]),
    },
    ...(added.length
      ? [{ label: 'Sections you added (home page)', options: added.map((b) => ({ value: `#${blockAnchor(b)}`, label: blockName(b) })) }]
      : []),
    {
      label: 'Products page, filtered',
      options: [
        { value: 'dir:export', label: 'All export products' },
        { value: 'dir:import', label: 'All import products' },
        ...categories.map((c) => ({ value: `cat:${c}`, label: `Category: ${c}` })),
      ],
    },
    {
      label: 'Tea page, on a tab',
      options: [
        { value: 'tab:tea-export', label: 'Tea, Export tab' },
        { value: 'tab:tea-import', label: 'Tea, Import tab' },
      ],
    },
    { label: 'Contact page, with a type chosen', options: ENQUIRY_USES.map((u) => ({ value: `intent:${u.value}`, label: `Form: ${u.label}` })) },
    { label: 'Product page', options: products.filter((p) => p.published).map((p) => ({ value: `/products/${p.slug}`, label: p.name })) },
  ];
}
