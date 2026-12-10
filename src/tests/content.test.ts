import { describe, expect, it } from 'vitest';
import { BLOCKS, blockFields } from '../content/blocks';
import { defaults } from '../content/defaults';
import { clean, isSafeImage, isSafeLink, setUploadBase, text, image, link, list, toggle } from '../content/fields';
import { SECTIONS } from '../content/sections';
import { isSectionOn } from '../content/visibility';

describe('what editors may save', () => {
  it('allows only safe links', () => {
    for (const ok of ['', '#coffee', 'cat:Pulses', 'dir:export', 'tab:tea-import', 'intent:samples', '/products', 'https://x.co/a', 'mailto:a@b.co', 'tel:+251911'])
      expect(isSafeLink(ok), ok).toBe(true);
    for (const bad of ['javascript:alert(1)', '//evil.com', 'data:text/html,x', 'cat:<script>', 'dir:sideways', '#1bad', 'https://a b'])
      expect(isSafeLink(bad), bad).toBe(false);
  });

  it('allows only photos from the media library', () => {
    setUploadBase('https://s3.example.com/furtu-media/');
    expect(isSafeImage('https://s3.example.com/furtu-media/uploads/a-1.jpg')).toBe(true);
    expect(isSafeImage('/images/p/coffee.jpg')).toBe(true);
    // the old local upload folder no longer exists: photos live in the bucket
    expect(isSafeImage('/uploads/a-1.jpg')).toBe(false);
    expect(isSafeImage('https://s3.example.com/furtu-media/uploads/../x.jpg')).toBe(false);
    expect(isSafeImage('https://s3.example.com/furtu-media/uploads/a b.jpg')).toBe(false);
    expect(isSafeImage('https://s3.example.com/furtu-media-evil/x.jpg')).toBe(false);
    expect(isSafeImage('/images/../.env')).toBe(false);
    expect(isSafeImage('https://evil.com/x.jpg')).toBe(false);
  });

  it('cleans untrusted input field by field', () => {
    const fields = [text('title', 'Title', { max: 5 }), toggle('on', 'On'), image('img', 'Photo'), link('go', 'Link'), list('items', 'Items', [text('t', 'T')], { max: 2 })];
    const out = clean(fields, { title: ' Hello world\n', on: 'yes', img: 'javascript:x', go: 'javascript:x', items: [{ t: 'a', extra: 1 }, { t: 'b' }, { t: 'c' }], junk: true }, { on: true });
    expect(out).toEqual({ title: 'Hello', on: true, img: '', go: '', items: [{ t: 'a' }, { t: 'b' }] });
  });
});

describe('content definitions', () => {
  it('describe every default exactly (nothing would be silently dropped)', () => {
    for (const s of SECTIONS) {
      const d = (defaults as Record<string, unknown>)[s.key];
      expect(d, s.key).toBeTruthy();
      expect(clean(s.fields, d, d), s.key).toEqual(d);
    }
    expect(Object.keys(defaults).sort()).toEqual(SECTIONS.map((s) => s.key).sort());
  });

  it('give every addable section kind valid starting content', () => {
    for (const b of BLOCKS) {
      const names = new Set(blockFields(b).map((f) => f.key));
      for (const k of Object.keys(b.start)) expect(names.has(k), `${b.type}.${k}`).toBe(true);
    }
  });

  it('switch sections on and off', () => {
    expect(isSectionOn(defaults, 'coffee')).toBe(true);
    expect(isSectionOn({ ...defaults, coffee: { ...defaults.coffee, visible: false } }, 'coffee')).toBe(false);
    expect(isSectionOn(defaults, 'contact')).toBe(true);
    expect(isSectionOn(defaults, 'not-a-section')).toBe(true);
  });
});
