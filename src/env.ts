import './config/load-dotenv';
import { z } from 'zod';
import { applyS3Aliases } from './config/s3-aliases';

/**
 * Environment, validated once at startup. A missing or malformed variable stops the process
 * with a readable message instead of failing later in a confusing way.
 */
const bool = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((v) => v === 'true');

const optional = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const origin = z.url().transform((v) => v.replace(/\/$/, ''));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),

  /** Public URL of this API, e.g. https://furtu-api.app.aletcloud.com (docs, links in emails). */
  PUBLIC_API_URL: origin,
  /** The public website and the staff dashboard. Also the CORS allow-list. */
  WEB_URL: origin,
  ADMIN_URL: origin,

  DATABASE_URL: z.url(),
  DATABASE_PREPARED_STATEMENTS: bool('true'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DATABASE_SSL: z.enum(['disable', 'require', 'prefer']).default('disable'),

  /**
   * Signs staff sessions and encrypts secrets kept in the database (the SMTP password,
   * two-step login secrets). Changing it signs everyone out and those secrets must be entered again.
   */
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters'),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: bool('true'),
  /** Public address of the bucket's objects, e.g. https://s3.aletcloud.com/furtu-media */
  S3_PUBLIC_URL: origin,

  /**
   * Reverse proxies in front of the API that append to X-Forwarded-For (AletCloud's router,
   * or Caddy on a VPS). The client IP is read that many entries from the right, so a client
   * can't dodge rate limits by sending its own X-Forwarded-For. 0 = ignore X-Forwarded-For.
   */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),

  /** Where to tell the website to refresh its cache. Default: ${WEB_URL}/api/revalidate */
  WEB_REVALIDATE_URL: z.url().optional(),
  REVALIDATE_SECRET: z.string().min(24, 'must be at least 24 characters'),

  /** Fallback mail server, used only when none is saved in the admin (Email page). */
  SMTP_HOST: optional,
  SMTP_PORT: optional,
  SMTP_USER: optional,
  SMTP_PASS: optional,
  MAIL_FROM: optional,

  /** Optional: a webhook (Slack, Discord or any URL taking {"text": "..."}) pinged the first time an error is seen. */
  ERROR_WEBHOOK_URL: optional,
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  applyS3Aliases();
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
    console.error(`Invalid environment variables:\n${issues.join('\n')}`);
    process.exit(1);
  }
  return parsed.data;
}

export const env = load();
export const isProd = env.NODE_ENV === 'production';
/** Cookies get the Secure flag in production, and whenever the API is served over HTTPS (buildpack hosts may not set NODE_ENV). */
export const secureCookies = isProd || env.PUBLIC_API_URL.startsWith('https://');
