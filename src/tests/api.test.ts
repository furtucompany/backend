import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { defaults } from '../content/defaults';
import { db, schema, sql } from '../db';
import { codeAt, newSecret, stepAt } from '../lib/totp';
import { seal } from '../lib/secret';

// End-to-end through the HTTP layer against the test database (see global-setup.ts).
const app = createApp();
const ADMIN = 'http://localhost:5175';
const PASSWORD = 'correct horse battery';
let ipCounter = 0;
/** each test gets its own visitor address, so rate limits from one test don't spill into another */
const freshIp = () => `203.0.113.${++ipCounter}`;

type Json = Record<string, unknown> & { error?: { code: string; message: string; fields?: Record<string, string> } };
async function call(method: string, path: string, opts: { body?: unknown; cookie?: string; ip?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { 'X-Forwarded-For': opts.ip ?? freshIp() };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.origin !== null) headers.Origin = opts.origin ?? ADMIN;
  const res = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  return { res, status: res.status, json: (text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : {}) as Json };
}
const cookieFrom = (res: Response, name = 'furtu_session') => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
  return raw ? raw.split(';')[0] : '';
};
async function signIn(email: string) {
  const r = await call('POST', '/v1/auth/login', { body: { email, password: PASSWORD } });
  expect(r.status).toBe(200);
  return cookieFrom(r.res);
}

const intent = defaults.contact.types[0].label;
const enquiry = (over: Record<string, unknown> = {}) => ({
  intent,
  name: 'Abebe Kebede',
  email: 'Buyer@Example.com',
  company: 'Addis Imports',
  message: 'We would like 2 containers.',
  startedAt: Date.now() - 10_000,
  website: '',
  ...over,
});

beforeAll(async () => {
  const hash = await bcrypt.hash(PASSWORD, 4);
  await db.insert(schema.users).values([
    { email: 'admin@test.local', name: 'Admin', role: 'admin', passwordHash: hash },
    { email: 'editor@test.local', name: 'Editor', role: 'editor', passwordHash: hash },
  ]);
});
afterAll(async () => {
  await sql.end({ timeout: 5 });
});

describe('public reads', () => {
  it('serves the health check and the merged site content', async () => {
    expect((await call('GET', '/health')).json.status).toBe('ok');
    const site = (await call('GET', '/v1/site')).json as { general: { brand: string }; page: { order: string[] } };
    expect(site.general.brand).toBe(defaults.general.brand);
    expect(site.page.order).toContain('contact');
  });

  it('keeps the enquiry alert address private', async () => {
    await db.insert(schema.settings).values([{ key: 'notifyEmail', value: 'team@test.local' }, { key: 'email', value: 'hello@test.local' }]);
    const s = (await call('GET', '/v1/settings')).json;
    expect(s.email).toBe('hello@test.local');
    expect(s).not.toHaveProperty('notifyEmail');
  });
});

describe('enquiry form', () => {
  it('saves a valid enquiry', async () => {
    const r = await call('POST', '/v1/enquiries', { body: enquiry(), origin: 'http://localhost:3100' });
    expect(r.status).toBe(200);
    expect(r.json.ok).toBe(true);
    const rows = await db.select().from(schema.enquiries).where(eq(schema.enquiries.name, 'Abebe Kebede'));
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe('buyer@example.com');
    expect(rows[0].status).toBe('new');
  });

  it('lists every problem with the fields', async () => {
    const r = await call('POST', '/v1/enquiries', { body: enquiry({ name: '', email: 'not-an-email' }) });
    expect(r.status).toBe(422);
    expect(r.json.error?.code).toBe('validation_failed');
    expect(Object.keys(r.json.error?.fields ?? {}).sort()).toEqual(['email', 'name']);
  });

  it('refuses an enquiry type that is not offered', async () => {
    const r = await call('POST', '/v1/enquiries', { body: enquiry({ intent: 'Free money' }) });
    expect(r.status).toBe(422);
    expect(r.json.error?.fields).toHaveProperty('intent');
  });

  it('thanks spam without saving it (hidden field, or sent too fast)', async () => {
    const before = (await db.select().from(schema.enquiries)).length;
    const trap = await call('POST', '/v1/enquiries', { body: enquiry({ website: 'http://spam.example', name: 'Bot' }) });
    const fast = await call('POST', '/v1/enquiries', { body: enquiry({ startedAt: Date.now(), name: 'Fast bot' }) });
    expect([trap.status, fast.status]).toEqual([200, 200]);
    expect(trap.json.ok).toBe(true);
    expect((await db.select().from(schema.enquiries)).length).toBe(before);
  });

  it('limits one visitor to 5 enquiries in 10 minutes', async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await call('POST', '/v1/enquiries', { body: enquiry({ name: `Buyer ${i}` }), ip })).status).toBe(200);
    const r = await call('POST', '/v1/enquiries', { body: enquiry({ name: 'Buyer 6' }), ip });
    expect(r.status).toBe(429);
    expect(Number(r.res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('sign-in', () => {
  it('refuses a wrong password with one message for every case', async () => {
    const wrong = await call('POST', '/v1/auth/login', { body: { email: 'admin@test.local', password: 'nope-nope-nope' } });
    const nobody = await call('POST', '/v1/auth/login', { body: { email: 'nobody@test.local', password: PASSWORD } });
    expect([wrong.status, nobody.status]).toEqual([401, 401]);
    expect(wrong.json.error?.message).toBe(nobody.json.error?.message);
  });

  it('signs in, reads the account, and signs out', async () => {
    const cookie = await signIn('admin@test.local');
    expect(cookie).toMatch(/^furtu_session=.+/);
    const me = await call('GET', '/v1/auth/me', { cookie });
    expect(me.json).toMatchObject({ email: 'admin@test.local', role: 'admin', twoStep: false });
    const out = await call('POST', '/v1/auth/logout', { cookie });
    expect(out.status).toBe(200);
    expect(out.res.headers.getSetCookie().join()).toMatch(/furtu_session=;/);
  });

  it('ends every session after "sign out everywhere"', async () => {
    const cookie = await signIn('editor@test.local');
    expect((await call('POST', '/v1/auth/sign-out-everywhere', { cookie })).status).toBe(200);
    expect((await call('GET', '/v1/auth/me', { cookie })).status).toBe(401);
  });

  it('asks for the code when two-step login is on, and accepts a valid one', async () => {
    const secret = newSecret();
    const hash = await bcrypt.hash(PASSWORD, 4);
    await db.insert(schema.users).values({ email: 'twostep@test.local', name: '2FA', role: 'editor', passwordHash: hash, totpSecret: seal(secret) });
    const first = await call('POST', '/v1/auth/login', { body: { email: 'twostep@test.local', password: PASSWORD } });
    expect(first.json.step).toBe('code');
    expect(cookieFrom(first.res)).toBe('');
    const pending = cookieFrom(first.res, 'furtu_pending');
    const bad = await call('POST', '/v1/auth/login/code', { body: { code: '000000' }, cookie: pending });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.fields).toHaveProperty('code');
    const good = await call('POST', '/v1/auth/login/code', { body: { code: codeAt(secret, stepAt()) }, cookie: pending });
    expect(good.status).toBe(200);
    expect(cookieFrom(good.res)).toMatch(/^furtu_session=.+/);
  });
});

describe('roles', () => {
  it('lets editors do everyday work but not administrator tasks', async () => {
    const cookie = await signIn('editor@test.local');
    expect((await call('GET', '/v1/admin/dashboard', { cookie })).status).toBe(200);
    expect((await call('GET', '/v1/admin/enquiries', { cookie })).status).toBe(200);
    for (const [method, path] of [
      ['GET', '/v1/admin/users'],
      ['GET', '/v1/admin/settings'],
      ['GET', '/v1/admin/system'],
      ['GET', '/v1/admin/export/backup.json'],
    ]) expect((await call(method, path, { cookie })).status, `${method} ${path}`).toBe(403);
    const [row] = await db.select().from(schema.enquiries).limit(1);
    expect((await call('DELETE', `/v1/admin/enquiries/${row.id}`, { cookie })).status).toBe(403);
    expect((await call('POST', '/v1/admin/enquiries/bulk', { cookie, body: { op: 'delete', ids: [row.id] } })).status).toBe(403);
    expect((await call('POST', '/v1/admin/enquiries/bulk', { cookie, body: { op: 'quoted', ids: [row.id] } })).status).toBe(200);
  });

  it('lets administrators manage users, but not demote or remove themselves', async () => {
    const cookie = await signIn('admin@test.local');
    const users = (await call('GET', '/v1/admin/users', { cookie })).json as unknown as { id: number; email: string }[];
    const me = users.find((u) => u.email === 'admin@test.local')!;
    expect((await call('POST', `/v1/admin/users/${me.id}/role`, { cookie, body: { role: 'editor' } })).status).toBe(409);
    expect((await call('DELETE', `/v1/admin/users/${me.id}`, { cookie })).status).toBe(409);
    const added = await call('POST', '/v1/admin/users', { cookie, body: { email: 'new@test.local', name: 'New', role: 'editor', password: 'short' } });
    expect(added.status).toBe(422);
    expect(added.json.error?.fields).toHaveProperty('password');
  });

  it('records changes in the activity log', async () => {
    const cookie = await signIn('admin@test.local');
    const r = await call('PUT', '/v1/admin/content/sections/announcement', { cookie, body: { data: { ...defaults.announcement, text: 'Harvest 2027 now booking' } } });
    expect(r.status).toBe(200);
    const log = (await call('GET', '/v1/admin/activity', { cookie })).json as { items: { action: string; target: string }[] };
    expect(log.items[0]).toMatchObject({ action: 'Edited website content' });
  });
});

describe('website helpers', () => {
  it('gives sitemap dates for published products only', async () => {
    await db.insert(schema.products).values([
      { name: 'Washed coffee', slug: 'washed', direction: 'export', category: 'Coffee', published: true },
      { name: 'Hidden', slug: 'hidden', direction: 'export', category: 'Coffee', published: false },
    ]);
    const r = (await call('GET', '/v1/sitemap', { origin: null })).json as { content: string | null; products: { slug: string; at: string }[] };
    expect(r.products.map((p) => p.slug)).toEqual(['washed']);
    expect(r.products[0].at).toMatch(/^\d{4}-\d\d-\d\dT/);
  });

  it('accepts error reports sent by navigator.sendBeacon (JSON as text/plain)', async () => {
    const res = await app.request('/v1/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: 'http://localhost:3100', 'X-Forwarded-For': freshIp() },
      body: JSON.stringify({ message: 'TypeError: beacon test', path: '/coffee/12' }),
    });
    expect(res.status).toBe(204);
    const [row] = await db.select().from(schema.errorLog).where(eq(schema.errorLog.message, 'TypeError: beacon test'));
    expect(row).toMatchObject({ source: 'browser', path: '/coffee/:id' });
  });

  it('marks a report as from the server only with the shared secret', async () => {
    const send = (auth?: string) =>
      app.request('/v1/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': freshIp(), ...(auth ? { Authorization: auth } : {}) },
        body: JSON.stringify({ message: `server test ${auth ? 'signed' : 'unsigned'}`, source: 'server' }),
      });
    expect((await send('Bearer test-revalidate-secret-xxxxxxxx')).status).toBe(204);
    expect((await send()).status).toBe(204);
    const rows = await db.select().from(schema.errorLog);
    expect(rows.find((r) => r.message === 'server test signed')?.source).toBe('server');
    expect(rows.find((r) => r.message === 'server test unsigned')?.source).toBe('browser');
  });
});

describe('media library', () => {
  it('refuses to delete a photo that is still used, or one that came with the website', async () => {
    const cookie = await signIn('admin@test.local');
    const url = 'http://localhost:9020/test/uploads/in-use.jpg';
    const [upload, stat] = await db
      .insert(schema.media)
      .values([
        { url, name: 'in-use.jpg', size: 10, kind: 'upload' },
        { url: '/images/coffee.jpg', name: 'coffee.jpg', size: 10, kind: 'static' },
      ])
      .returning();
    await db.insert(schema.products).values({ name: 'Uses photo', slug: 'uses-photo', direction: 'export', category: 'Coffee', published: true, image: url });
    const used = await call('DELETE', `/v1/admin/media/${upload.id}`, { cookie });
    expect(used.status).toBe(409);
    expect(used.json.error?.message).toContain('Product: Uses photo');
    expect((await call('DELETE', `/v1/admin/media/${stat.id}`, { cookie })).status).toBe(409);
    const list = (await call('GET', '/v1/admin/media', { cookie })).json as unknown as { url: string; previewUrl: string; usedIn: string[] }[];
    expect(list.find((m) => m.url === url)?.usedIn).toEqual(['Product: Uses photo']);
    expect(list.find((m) => m.url === '/images/coffee.jpg')?.previewUrl).toBe('http://localhost:3100/images/coffee.jpg');
  });

  it('only lets a product use a photo from the library', async () => {
    const cookie = await signIn('editor@test.local');
    const base = { name: 'Sesame', direction: 'export', category: 'Oilseeds', published: true };
    const bad = await call('POST', '/v1/admin/products', { cookie, body: { ...base, image: 'https://evil.example/x.jpg' } });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.fields).toHaveProperty('image');
    const good = await call('POST', '/v1/admin/products', { cookie, body: { ...base, image: 'http://localhost:9020/test/uploads/a.jpg' } });
    expect(good.status).toBe(200);
  });
});
