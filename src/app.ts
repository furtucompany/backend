import { swaggerUI } from '@hono/swagger-ui';
import { OpenAPIHono } from '@hono/zod-openapi';
import { sql as dsql } from 'drizzle-orm';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import { setUploadBase } from './content/fields';
import { db } from './db';
import { env } from './env';
import { recordError } from './lib/error-report';
import { ApiError, errorBody } from './lib/errors';
import { log } from './lib/logger';
import { requireAdminOrigin } from './middleware/auth';
import { buildOpenApiDocument } from './openapi/document';
import { adminRoutes } from './routes/admin';
import { UPLOAD_BODY_LIMIT } from './routes/admin/media';
import { authRoutes } from './routes/auth';
import { publicRoutes } from './routes/public';

/**
 * The Furtu API.
 *
 *   /health               liveness + database check
 *   /v1/...               public endpoints (website reads, enquiry form, newsletter, error reports)
 *   /v1/auth/...          staff sign-in, two-step login, own account
 *   /v1/admin/...         admin endpoints (staff session cookie)
 *   /openapi.json, /docs  API contract and explorer
 */
export function createApp() {
  // photos chosen in the admin must come from our own bucket (or the website's /images/)
  setUploadBase(env.S3_PUBLIC_URL);

  const app = new OpenAPIHono();

  app.use('*', requestId());
  app.use('*', async (c, next) => {
    const start = performance.now();
    await next();
    if (c.req.path === '/health') return;
    log.info('request', { id: c.get('requestId'), method: c.req.method, path: c.req.path, status: c.res.status, ms: Math.round(performance.now() - start) });
  });
  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site', xFrameOptions: 'DENY' }));

  // The website and the admin may call the API from the browser. Only the admin's address gets
  // credentialed CORS: a script running on the website can never read a staff member's responses.
  // CORS runs before the body limit, so a too-large request still gets a readable 413.
  const corsBase = {
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['Content-Disposition', 'Retry-After'],
    maxAge: 600,
  };
  const adminCors = cors({ ...corsBase, origin: env.ADMIN_URL, credentials: true });
  const publicCors = cors({ ...corsBase, origin: env.WEB_URL, credentials: false });
  app.use('*', (c, next) => (c.req.header('Origin') === env.ADMIN_URL ? adminCors(c, next) : publicCors(c, next)));

  // 256 KB is plenty for any JSON body; photo uploads get their own, larger limit
  const small = bodyLimit({ maxSize: 256 * 1024, onError: (c) => c.json(errorBody('too_large', 'Request too large'), 413) });
  const upload = bodyLimit({ maxSize: UPLOAD_BODY_LIMIT, onError: (c) => c.json(errorBody('too_large', 'Upload up to 12 photos of 8 MB or less at a time.'), 413) });
  app.use('*', (c, next) => (c.req.method === 'POST' && c.req.path === '/v1/admin/media' ? upload(c, next) : small(c, next)));

  // cookie-authenticated routes only accept changes sent from the admin's own address (CSRF)
  app.use('/v1/admin/*', requireAdminOrigin);
  app.use('/v1/auth/*', requireAdminOrigin);

  app.get('/health', async (c) => {
    try {
      await db.execute(dsql`select 1`);
      return c.json({ status: 'ok', time: new Date().toISOString() });
    } catch {
      return c.json({ status: 'degraded', database: 'unreachable' }, 503);
    }
  });

  app.route('/v1', publicRoutes);
  app.route('/v1/auth', authRoutes);
  app.route('/v1/admin', adminRoutes);

  app.openAPIRegistry.registerComponent('securitySchemes', 'StaffSession', {
    type: 'apiKey',
    in: 'cookie',
    name: 'furtu_session',
    description: "Set by POST /v1/auth/login (and /v1/auth/login/code). Send requests with credentials: 'include'.",
  });
  let openApiDoc: ReturnType<typeof buildOpenApiDocument> | null = null;
  app.get('/openapi.json', (c) => c.json((openApiDoc ??= buildOpenApiDocument(app))));
  app.get('/docs', swaggerUI({ url: '/openapi.json' }));

  app.notFound((c) => c.json(errorBody('not_found', 'Not found'), 404));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(errorBody(err.code, err.message, err.fields), err.status);
    }
    if (err instanceof HTTPException) {
      return c.json(errorBody('bad_request', err.message || 'Bad request'), err.status);
    }
    log.error('unhandled error', { id: c.get('requestId'), method: c.req.method, path: c.req.path, err });
    void recordError({ source: 'server', message: err instanceof Error ? err.message : String(err), detail: err instanceof Error ? (err.stack ?? '') : '', path: c.req.path });
    return c.json(errorBody('internal', 'Something went wrong on our side. Please try again.'), 500);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
