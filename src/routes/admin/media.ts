import { createRoute, z } from '@hono/zod-openapi';
import { desc, eq } from 'drizzle-orm';
import { env } from '../../env';
import { db, schema } from '../../db';
import { logActivity } from '../../lib/activity';
import { ApiError } from '../../lib/errors';
import { log } from '../../lib/logger';
import type { AuthEnv } from '../../middleware/auth';
import { errors, json, router } from '../../openapi/route';
import { IdParam, MediaItemSchema, OkMessageSchema, UploadResultSchema } from '../../openapi/schemas';
import { mediaUsage } from '../../services/media-usage';
import { deleteImage, MAX_IMAGE_BYTES, saveImage } from '../../services/storage';

/**
 * The photo library. Uploaded photos live in the bucket; the photos that came with the website
 * (kind "static", /images/… paths) are served by the website itself and cannot be deleted.
 */
export const adminMediaRoutes = router<AuthEnv>();
const tags = ['Admin · Media'];
const security = [{ StaffSession: [] }];

export const MAX_FILES = 12;
/** Upper bound for one upload request: 12 photos of 8 MB plus form overhead */
export const UPLOAD_BODY_LIMIT = MAX_FILES * MAX_IMAGE_BYTES + 1024 * 1024;

type Row = typeof schema.media.$inferSelect;
const toItem = (r: Row, usage: Map<string, string[]>) => ({
  id: r.id,
  url: r.url,
  previewUrl: r.kind === 'static' ? `${env.WEB_URL}${r.url}` : r.url,
  name: r.name,
  size: r.size,
  kind: r.kind,
  usedIn: usage.get(r.url) ?? [],
});

adminMediaRoutes.openapi(
  createRoute({
    method: 'get',
    path: '/media',
    tags,
    security,
    summary: 'Every photo in the library (website photos first, then uploads, newest first), with where each is used',
    responses: { 200: json(z.array(MediaItemSchema)), ...errors(401) },
  }),
  async (c) => {
    const [rows, usage] = await Promise.all([
      db.select().from(schema.media).orderBy(desc(schema.media.kind), desc(schema.media.id)),
      mediaUsage(),
    ]);
    return c.json(
      rows.map((r) => toItem(r, usage)),
      200,
    );
  },
);

adminMediaRoutes.openapi(
  createRoute({
    method: 'post',
    path: '/media',
    tags,
    security,
    summary: 'Upload up to 12 photos (multipart field "files"; JPEG, PNG, WebP or AVIF, 8 MB each)',
    description:
      'The real file contents are checked, not just the name. Each photo that fails is listed in `failed`; the rest are added. ' +
      '`ok` is false when any file failed.',
    request: {
      body: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: z.object({
              // one file or several under the same name; checked in the handler
              files: z.any().openapi({ type: 'array', items: { type: 'string', format: 'binary' } }),
            }),
          },
        },
      },
    },
    responses: { 200: json(UploadResultSchema), ...errors(401, 403, 413, 422) },
  }),
  async (c) => {
    const user = c.var.user;
    // the request validator has already read the form; parseBody returns that same parsed copy
    const form = await c.req.parseBody({ all: true });
    const files = [form.files ?? []]
      .flat()
      .filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f && (f as File).size > 0);
    if (!files.length) throw new ApiError(422, 'validation_failed', 'Choose a photo to upload.');
    if (files.length > MAX_FILES) throw new ApiError(422, 'validation_failed', `Upload up to ${MAX_FILES} photos at a time.`);

    const added: Row[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try {
        const url = await saveImage(file);
        const name = file.name.replace(/[^\w .()-]+/g, '').slice(0, 120) || 'photo';
        const [row] = await db.insert(schema.media).values({ url, name, size: file.size, kind: 'upload' }).returning();
        added.push(row);
      } catch (err) {
        const known = err instanceof Error && /^(Image must|Upload a)/.test(err.message);
        if (!known) log.error('photo upload failed', { err, file: file.name });
        failed.push(`${file.name}: ${known ? (err as Error).message : 'Could not store the photo. Try again.'}`);
      }
    }
    if (added.length) await logActivity(user, 'Uploaded photos', added.map((i) => i.name).join(', '));
    const empty = new Map<string, string[]>();
    return c.json(
      {
        ok: failed.length === 0,
        message: failed.length ? failed.join(' ') : added.length === 1 ? 'Photo uploaded.' : `${added.length} photos uploaded.`,
        items: added.map((r) => toItem(r, empty)),
        failed,
      },
      200,
    );
  },
);

adminMediaRoutes.openapi(
  createRoute({
    method: 'delete',
    path: '/media/{id}',
    tags,
    security,
    summary: 'Delete an uploaded photo (refused while it is used on the website or in a product)',
    request: { params: IdParam },
    responses: { 200: json(OkMessageSchema), ...errors(401, 403, 404, 409) },
  }),
  async (c) => {
    const { id } = c.req.valid('param');
    const item = await db.query.media.findFirst({ where: eq(schema.media.id, id) });
    if (!item) throw new ApiError(404, 'not_found', 'This photo no longer exists.');
    if (item.kind !== 'upload') throw new ApiError(409, 'conflict', 'Photos that came with the website cannot be deleted.');
    const used = (await mediaUsage()).get(item.url);
    if (used?.length) throw new ApiError(409, 'conflict', `This photo is in use (${used.join('; ')}). Replace it there first.`);

    await db.delete(schema.media).where(eq(schema.media.id, item.id));
    await deleteImage(item.url).catch((err) => log.error('could not delete photo from storage', { err, url: item.url }));
    await logActivity(c.var.user, 'Deleted photo', item.name);
    return c.json({ ok: true as const, message: 'Photo deleted.' }, 200);
  },
);
