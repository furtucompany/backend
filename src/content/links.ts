// Turns the link values editors pick in the admin into real anchors.
// Safe to import from client components.
import { anchorHref, PAGES } from './pages';

/** What an enquiry type is used for. Links and product pages preselect a type by its use. */
export const ENQUIRY_USES = [
  { value: 'coffee-export', label: 'Coffee export' },
  { value: 'tea-export', label: 'Tea export' },
  { value: 'food-export', label: 'Food export' },
  { value: 'samples', label: 'Samples and spec sheets' },
  { value: 'food-import', label: 'Food import (wholesale)' },
  { value: 'tea-import', label: 'Tea import (wholesale)' },
  { value: 'supplier', label: 'Suppliers' },
  { value: 'other', label: 'Other' },
] as const;

export type EnquiryUse = (typeof ENQUIRY_USES)[number]['value'];
export type EnquiryType = { label: string; use: string };

export function enquiryUseFor(direction: string, category: string): EnquiryUse {
  if (direction === 'export') return category === 'Coffee' ? 'coffee-export' : category === 'Tea' ? 'tea-export' : 'food-export';
  return category === 'Tea' ? 'tea-import' : 'food-import';
}

/** The enquiry type to preselect for a use, falling back to the first one */
export const typeForUse = (types: EnquiryType[], use: string | undefined) => types.find((t) => t.use === use) ?? types[0];

export type LinkProps = {
  href: string;
  'data-filter'?: string;
  'data-tab'?: string;
  'data-intent'?: string;
  target?: string;
  rel?: string;
};

/**
 * `hidden` lists home-page anchors that are switched off, so links to them can be dropped.
 * Returns null when there is nothing to link to.
 *
 * Section links open the section's own page ("#coffee" → /coffee). Filters, tea tabs and enquiry
 * types travel in the address (/products?cat=Pulses, /tea?tab=tea-import, /contact?type=samples),
 * and the data-* attributes let a page that already shows the target act on it without reloading.
 */
export function resolveLink(link: string, hidden?: readonly string[]): LinkProps | null {
  if (!link) return null;
  const off = (id: string) => !!hidden?.includes(id);
  if (link.startsWith('#')) {
    const id = link.slice(1);
    return off(id) ? null : { href: anchorHref(id) };
  }
  if (link.startsWith('cat:') || link.startsWith('dir:')) {
    if (off('products')) return null;
    const [key, val] = [link.slice(0, 3), link.slice(4)];
    return { href: `${PAGES.products.path}?${key}=${encodeURIComponent(val)}`, 'data-filter': link };
  }
  if (link.startsWith('tab:')) return off('tea') ? null : { href: `${PAGES.tea.path}?tab=${link.slice(4)}`, 'data-tab': link.slice(4) };
  if (link.startsWith('intent:')) return { href: `${PAGES.contact.path}?type=${link.slice(7)}`, 'data-intent': link.slice(7) };
  if (/^https?:\/\//i.test(link)) return { href: link, target: '_blank', rel: 'noopener' };
  return { href: link };
}

/** Home-page anchors that disappear when a section is switched off */
export const SECTION_ANCHORS: Record<string, string[]> = {
  trade: ['trade'],
  coffee: ['coffee', 'origins', 'terms'],
  tea: ['tea'],
  food: ['food', 'food-export', 'food-import', 'catalog', 'steps', 'supply'],
  products: ['products'],
  logistics: ['logistics', 'calendar'],
  quality: ['quality'],
  samples: ['samples'],
  company: ['company'],
  faq: ['faq'],
};
