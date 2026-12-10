// The website's own pages. Each one shows a built-in section (plus a few that belong with it),
// so menu items open a real page instead of scrolling the home page. Safe to import anywhere.

export type PageKey = 'coffee' | 'tea' | 'food' | 'products' | 'logistics' | 'quality' | 'company' | 'faq' | 'contact';

export const PAGES: Record<PageKey, { path: string; title: string; sections: string[] }> = {
  coffee: { path: '/coffee', title: 'Coffee', sections: ['coffee', 'samples', 'contact'] },
  tea: { path: '/tea', title: 'Tea', sections: ['tea', 'samples', 'contact'] },
  food: { path: '/food', title: 'Food', sections: ['food', 'contact'] },
  products: { path: '/products', title: 'Products', sections: ['products', 'contact'] },
  logistics: { path: '/logistics', title: 'Seasons & logistics', sections: ['logistics', 'contact'] },
  quality: { path: '/quality', title: 'Quality & compliance', sections: ['quality', 'samples', 'contact'] },
  company: { path: '/company', title: 'Company', sections: ['company', 'contact'] },
  faq: { path: '/faq', title: 'Buyer FAQ', sections: ['faq', 'contact'] },
  contact: { path: '/contact', title: 'Contact', sections: ['contact'] },
};
export const PAGE_KEYS = Object.keys(PAGES) as PageKey[];

/** Which page each home-page anchor lives on. Anchors not listed stay on the home page. */
const ANCHOR_PAGE: Record<string, PageKey> = {
  coffee: 'coffee', origins: 'coffee', terms: 'coffee',
  tea: 'tea', 'tea-export': 'tea', 'tea-import': 'tea',
  food: 'food', 'food-export': 'food', 'food-import': 'food', catalog: 'food', steps: 'food', supply: 'food',
  products: 'products',
  logistics: 'logistics', calendar: 'logistics',
  quality: 'quality',
  company: 'company',
  faq: 'faq',
  contact: 'contact',
};

/** "#origins" → "/coffee#origins", "#coffee" → "/coffee", "#trade" → "/#trade" */
export function anchorHref(id: string): string {
  const page = ANCHOR_PAGE[id];
  if (!page) return id === 'top' ? '/' : `/#${id}`;
  return id === page ? PAGES[page].path : `${PAGES[page].path}#${id}`;
}

/** The page a built-in section has, if any (used for "Learn more" links on the home page) */
export const pageOfSection = (key: string): PageKey | null => (key in PAGES && key !== 'contact' ? (key as PageKey) : null);

/** The page's short name (breadcrumbs), edited in the admin under Search & sharing → Each page on Google */
export function pageName(c: { seo: { pages: Partial<Record<PageKey, { name?: string }>> } }, k: PageKey) {
  return c.seo.pages[k]?.name?.trim() || PAGES[k].title;
}
