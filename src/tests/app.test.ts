import { describe, expect, it } from 'vitest';
import { createApp } from '../app';

// Behaviour that needs no data: routing, the contract document, headers and the guards.
const app = createApp();
const ADMIN = 'http://localhost:5175';

describe('app', () => {
  it('answers unknown paths with the standard error body', async () => {
    const res = await app.request('/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: 'not_found', message: 'Not found' } });
  });

  it('publishes the OpenAPI document with every area of the API', async () => {
    const doc = (await (await app.request('/openapi.json')).json()) as { paths: Record<string, unknown>; components: { securitySchemes: Record<string, unknown> } };
    for (const p of ['/v1/site', '/v1/products', '/v1/enquiries', '/v1/auth/login', '/v1/admin/dashboard', '/v1/admin/content/sections/{key}', '/v1/admin/media', '/v1/admin/enquiries/bulk', '/v1/admin/system'])
      expect(doc.paths, p).toHaveProperty([p]);
    expect(doc.components.securitySchemes.StaffSession).toMatchObject({ in: 'cookie', name: 'furtu_session' });
  });

  it('sends security headers', async () => {
    const res = await app.request('/nope');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('lets only the website and the admin call it from a browser; only the admin with cookies', async () => {
    const ok = await app.request('/v1/products', { method: 'OPTIONS', headers: { Origin: ADMIN, 'Access-Control-Request-Method': 'GET' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe(ADMIN);
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    const web = await app.request('/v1/products', { method: 'OPTIONS', headers: { Origin: 'http://localhost:3100', 'Access-Control-Request-Method': 'POST' } });
    expect(web.headers.get('access-control-allow-origin')).toBe('http://localhost:3100');
    expect(web.headers.get('access-control-allow-credentials')).toBeNull();
    // the website's address never gets credentialed access to staff routes
    const webAdmin = await app.request('/v1/admin/products', { method: 'OPTIONS', headers: { Origin: 'http://localhost:3100', 'Access-Control-Request-Method': 'GET' } });
    expect(webAdmin.headers.get('access-control-allow-credentials')).toBeNull();
    const evil = await app.request('/v1/products', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('asks for a sign-in on admin reads', async () => {
    const res = await app.request('/v1/admin/dashboard');
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('unauthorized');
  });

  it('refuses admin and auth changes that do not come from the admin (CSRF)', async () => {
    for (const [method, path] of [
      ['POST', '/v1/auth/login'],
      ['PUT', '/v1/admin/settings'],
      ['DELETE', '/v1/admin/media/1'],
    ]) {
      const none = await app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: '{}' });
      expect(none.status, `${method} ${path} without Origin`).toBe(403);
      const other = await app.request(path, { method, headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: '{}' });
      expect(other.status, `${method} ${path} from another site`).toBe(403);
    }
  });

  it('refuses oversized JSON bodies', async () => {
    const res = await app.request('/v1/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'x'.repeat(300_000) }) });
    expect(res.status).toBe(413);
  });

  it('lets the website read a too-large answer (CORS headers on the 413)', async () => {
    const res = await app.request('/v1/enquiries', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3100' }, body: JSON.stringify({ message: 'x'.repeat(300_000) }) });
    expect(res.status).toBe(413);
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3100');
  });
});
