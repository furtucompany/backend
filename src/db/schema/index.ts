import { bigint, boolean, index, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';
import { ENQUIRY_STATUSES } from '../../lib/constants';

/*
 * The Furtu database. Same tables and columns as the original single-app version (SQLite),
 * moved to PostgreSQL: booleans are real booleans, JSON is jsonb, times are timestamptz.
 */

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const timestamps = {
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
};

export type Direction = 'export' | 'import';
export type Spec = { label: string; value: string };

export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    direction: text('direction', { enum: ['export', 'import'] }).notNull(),
    category: text('category').notNull(),
    summary: text('summary').notNull().default(''),
    description: text('description').notNull().default(''),
    image: text('image').notNull().default(''),
    imageAlt: text('image_alt').notNull().default(''),
    specs: jsonb('specs').$type<Spec[]>().notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
    published: boolean('published').notNull().default(true),
    ...timestamps,
  },
  (t) => [index('products_dir_idx').on(t.direction, t.category)],
);

export const origins = pgTable('coffee_origins', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  process: text('process').notNull().default(''),
  altitude: text('altitude').notNull().default(''),
  grades: text('grades').notNull().default(''),
  profile: text('profile').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const teaGrades = pgTable('tea_grades', {
  id: serial('id').primaryKey(),
  direction: text('direction', { enum: ['export', 'import'] }).notNull(),
  grade: text('grade').notNull(),
  type: text('type').notNull().default(''),
  bestFor: text('best_for').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const faqs = pgTable('faqs', {
  id: serial('id').primaryKey(),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  published: boolean('published').notNull().default(true),
});

export { ENQUIRY_STATUSES, type EnquiryStatus } from '../../lib/constants';

export const enquiries = pgTable(
  'enquiries',
  {
    id: serial('id').primaryKey(),
    intent: text('intent').notNull(),
    product: text('product').notNull().default(''),
    quantity: text('quantity').notNull().default(''),
    name: text('name').notNull(),
    company: text('company').notNull().default(''),
    email: text('email').notNull(),
    phone: text('phone').notNull().default(''),
    country: text('country').notNull().default(''),
    message: text('message').notNull().default(''),
    status: text('status', { enum: ENQUIRY_STATUSES }).notNull().default('new'),
    notes: text('notes').notNull().default(''),
    ip: text('ip').notNull().default(''),
    userAgent: text('user_agent').notNull().default(''),
    ...timestamps,
  },
  (t) => [index('enquiries_status_idx').on(t.status, t.createdAt)],
);

export const subscribers = pgTable('subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  source: text('source').notNull().default('footer'),
  createdAt: ts('created_at').notNull().defaultNow(),
  unsubscribedAt: ts('unsubscribed_at'),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'editor'] }).notNull().default('editor'),
  // bumped on password change or sign-out-everywhere, invalidating old sessions
  sessionVersion: integer('session_version').notNull().default(1),
  lastLoginAt: ts('last_login_at'),
  // two-step login: the authenticator secret (encrypted, see lib/secret.ts; empty = off),
  // the last 30-second step used (a code works once) and hashed one-time recovery codes
  totpSecret: text('totp_secret').notNull().default(''),
  totpLastStep: integer('totp_last_step').notNull().default(0),
  recoveryCodes: jsonb('recovery_codes').$type<string[]>().notNull().default([]),
  createdAt: ts('created_at').notNull().defaultNow(),
});

// Rate limiting (sign-in attempts, forms), kept in the database so limits survive a restart
// and are shared when several API instances use the same database
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: bigint('reset_at', { mode: 'number' }).notNull(), // ms since epoch
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull().default(''),
});

// Editable page content: one JSON document per section (see src/content)
export const siteContent = pgTable('site_content', {
  key: text('key').primaryKey(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

// Media library: uploaded photos (bucket URLs) plus the photos that ship with the website (/images/...)
export const media = pgTable('media', {
  id: serial('id').primaryKey(),
  url: text('url').notNull().unique(),
  name: text('name').notNull().default(''),
  size: integer('size').notNull().default(0),
  kind: text('kind', { enum: ['upload', 'static'] }).notNull().default('upload'),
  createdAt: ts('created_at').notNull().defaultNow(),
});

// Emails sent to a buyer from the admin, or automatically
export const enquiryMessages = pgTable(
  'enquiry_messages',
  {
    id: serial('id').primaryKey(),
    enquiryId: integer('enquiry_id')
      .notNull()
      .references(() => enquiries.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ['reply', 'auto'] }).notNull().default('reply'),
    subject: text('subject').notNull().default(''),
    body: text('body').notNull().default(''),
    sentBy: text('sent_by').notNull().default(''),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('enquiry_messages_enquiry_idx').on(t.enquiryId)],
);

// Who changed what in the admin
export const activity = pgTable(
  'activity',
  {
    id: serial('id').primaryKey(),
    userEmail: text('user_email').notNull().default(''),
    action: text('action').notNull(),
    target: text('target').notNull().default(''),
    createdAt: ts('created_at').notNull().defaultNow(),
  },
  (t) => [index('activity_created_idx').on(t.createdAt)],
);

// Errors from the website's server and from visitors' browsers (POST /v1/reports), shown in the
// admin under System. Repeats of the same error bump `count` instead of adding rows.
export const errorLog = pgTable(
  'error_log',
  {
    id: serial('id').primaryKey(),
    source: text('source', { enum: ['server', 'browser'] }).notNull(),
    message: text('message').notNull(),
    detail: text('detail').notNull().default(''),
    path: text('path').notNull().default(''),
    fingerprint: text('fingerprint').notNull().unique(),
    count: integer('count').notNull().default(1),
    firstAt: ts('first_at').notNull().defaultNow(),
    lastAt: ts('last_at').notNull().defaultNow(),
  },
  (t) => [index('error_log_last_idx').on(t.lastAt)],
);

export type Product = typeof products.$inferSelect;
export type Origin = typeof origins.$inferSelect;
export type TeaGrade = typeof teaGrades.$inferSelect;
export type Faq = typeof faqs.$inferSelect;
export type Enquiry = typeof enquiries.$inferSelect;
export type Subscriber = typeof subscribers.$inferSelect;
export type User = typeof users.$inferSelect;
export type Media = typeof media.$inferSelect;
export type EnquiryMessage = typeof enquiryMessages.$inferSelect;
export type Activity = typeof activity.$inferSelect;
export type ErrorLogRow = typeof errorLog.$inferSelect;
