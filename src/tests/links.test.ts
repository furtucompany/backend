import { describe, expect, it } from 'vitest';
import { enquiryUseFor, resolveLink, typeForUse } from '../content/links';
import { anchorHref, pageOfSection } from '../content/pages';

describe('resolveLink', () => {
  it('opens a section’s own page', () => {
    expect(resolveLink('#coffee')).toEqual({ href: '/coffee' });
    expect(resolveLink('#origins')).toEqual({ href: '/coffee#origins' });
    expect(resolveLink('#calendar')).toEqual({ href: '/logistics#calendar' });
    expect(resolveLink('#top')).toEqual({ href: '/' });
    expect(resolveLink('#trade')).toEqual({ href: '/#trade' });
  });

  it('puts filters, tabs and enquiry types in the address, with data attributes', () => {
    expect(resolveLink('cat:Pulses & beans')).toEqual({ href: '/products?cat=Pulses%20%26%20beans', 'data-filter': 'cat:Pulses & beans' });
    expect(resolveLink('dir:import')).toEqual({ href: '/products?dir=import', 'data-filter': 'dir:import' });
    expect(resolveLink('tab:tea-import')).toEqual({ href: '/tea?tab=tea-import', 'data-tab': 'tea-import' });
    expect(resolveLink('intent:samples')).toEqual({ href: '/contact?type=samples', 'data-intent': 'samples' });
  });

  it('drops links to switched-off sections', () => {
    expect(resolveLink('#coffee', ['coffee'])).toBeNull();
    expect(resolveLink('cat:Coffee', ['products'])).toBeNull();
    expect(resolveLink('tab:tea-export', ['tea'])).toBeNull();
    expect(resolveLink('')).toBeNull();
  });

  it('opens outside sites in a new tab, keeps site paths', () => {
    expect(resolveLink('https://example.com')).toEqual({ href: 'https://example.com', target: '_blank', rel: 'noopener' });
    expect(resolveLink('/products/green-coffee-washed')).toEqual({ href: '/products/green-coffee-washed' });
  });
});

describe('pages', () => {
  it('maps anchors and sections to pages', () => {
    expect(anchorHref('food-import')).toBe('/food#food-import');
    expect(anchorHref('faq')).toBe('/faq');
    expect(pageOfSection('quality')).toBe('quality');
    expect(pageOfSection('contact')).toBeNull(); // the contact form shows on every page
    expect(pageOfSection('band')).toBeNull();
  });
});

describe('enquiry types', () => {
  it('chooses the right use for a product', () => {
    expect(enquiryUseFor('export', 'Coffee')).toBe('coffee-export');
    expect(enquiryUseFor('export', 'Spices')).toBe('food-export');
    expect(enquiryUseFor('import', 'Tea')).toBe('tea-import');
    const types = [{ label: 'General', use: 'other' }, { label: 'Samples', use: 'samples' }];
    expect(typeForUse(types, 'samples')?.label).toBe('Samples');
    expect(typeForUse(types, 'nope')?.label).toBe('General');
  });
});
