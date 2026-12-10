import type { SiteContent } from './defaults';

/**
 * Whether a section is switched on in the admin ("Show this section on the website").
 * Sections without that switch (e.g. contact) are always on. One place for the rule, used by
 * the menus, the section pages (404 when off) and the sitemap.
 */
export function isSectionOn(c: SiteContent, key: string): boolean {
  if (!Object.hasOwn(c, key)) return true;
  const section: object = c[key as keyof SiteContent];
  return !('visible' in section) || section.visible !== false;
}
