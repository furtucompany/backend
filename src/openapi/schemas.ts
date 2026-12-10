import { z } from '@hono/zod-openapi';
import { ENQUIRY_STATUSES } from '../lib/constants';

/**
 * Response and parameter schemas for the OpenAPI document. The admin and the website generate their
 * types from /openapi.json (`npm run api:types` in each), so these are the contract.
 */

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'validation_failed' }),
      message: z.string().openapi({ example: 'Please check the highlighted fields.' }),
      fields: z.record(z.string(), z.string()).optional(),
    }),
  })
  .openapi('Error');

export const OkSchema = z.object({ ok: z.literal(true) }).openapi('Ok');
/** An action that went through, with a message to show staff (or visitors) */
export const OkMessageSchema = z.object({ ok: z.literal(true), message: z.string() }).openapi('OkMessage');

export const IdParam = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .openapi({ param: { name: 'id', in: 'path' }, type: 'integer' }),
});
export const SlugParam = z.object({
  slug: z
    .string()
    .max(80)
    .openapi({ param: { name: 'slug', in: 'path' } }),
});
export const BlockIdParam = z.object({
  id: z
    .string()
    .regex(/^[a-f0-9]{8}$/)
    .openapi({ param: { name: 'id', in: 'path' }, example: 'ab12cd34' }),
});
export const SectionKeyParam = z.object({
  key: z
    .string()
    .max(40)
    .openapi({ param: { name: 'key', in: 'path' }, example: 'hero' }),
});

const date = z.iso.datetime();
export const DirectionSchema = z.enum(['export', 'import']).openapi('Direction');
export const RoleSchema = z.enum(['admin', 'editor']).openapi('Role');
export const EnquiryStatusSchema = z.enum(ENQUIRY_STATUSES).openapi('EnquiryStatus');
export const SpecSchema = z.object({ label: z.string(), value: z.string() }).openapi('Spec');

/* ── Public ──────────────────────────────────────────── */

export const PublicProductSchema = z
  .object({
    id: z.int(),
    slug: z.string(),
    name: z.string(),
    direction: DirectionSchema,
    category: z.string(),
    summary: z.string(),
    description: z.string(),
    image: z.string().openapi({ description: '/images/... (bundled with the website) or an absolute bucket URL' }),
    imageAlt: z.string(),
    specs: z.array(SpecSchema),
  })
  .openapi('PublicProduct');

export const BlockSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    visible: z.boolean(),
    name: z.string(),
    anchor: z.string(),
    background: z.string().optional(),
  })
  .catchall(z.unknown())
  .openapi('Block');

export const PageLayoutSchema = z.object({ order: z.array(z.string()), blocks: z.record(z.string(), BlockSchema) }).openapi('PageLayout');

export const SiteSchema = z.object({ page: PageLayoutSchema }).catchall(z.unknown()).openapi('Site', {
  description:
    'Every content section (keys of src/content/sections.ts, defaults filled in) plus the home-page layout. Typed by src/content/defaults.ts.',
});

export const OriginSchema = z
  .object({
    id: z.int(),
    name: z.string(),
    process: z.string(),
    altitude: z.string(),
    grades: z.string(),
    profile: z.string(),
    sortOrder: z.int(),
  })
  .openapi('Origin');
export const TeaGradeSchema = z
  .object({ id: z.int(), direction: DirectionSchema, grade: z.string(), type: z.string(), bestFor: z.string(), sortOrder: z.int() })
  .openapi('TeaGrade');
export const FaqSchema = z
  .object({ id: z.int(), question: z.string(), answer: z.string(), sortOrder: z.int(), published: z.boolean() })
  .openapi('Faq');

export const ListsSchema = z
  .object({
    origins: z.array(OriginSchema),
    teaExport: z.array(TeaGradeSchema),
    teaImport: z.array(TeaGradeSchema),
    faqs: z.array(FaqSchema),
  })
  .openapi('Lists');

export const SettingsSchema = z.record(z.string(), z.string()).openapi('Settings', {
  description: 'email, phone, whatsapp (digits only), address, hours, linkedin, facebook, telegram',
});

/* ── Auth ────────────────────────────────────────────── */

export const MeSchema = z
  .object({
    id: z.int(),
    email: z.string(),
    name: z.string(),
    role: RoleSchema,
    twoStep: z.boolean(),
    recoveryCodesLeft: z.int(),
  })
  .openapi('Me');

export const LoginResultSchema = z
  .union([z.object({ step: z.literal('done'), user: MeSchema }), z.object({ step: z.literal('code') })])
  .openapi('LoginResult');

export const TwoStepSetupSchema = z
  .object({
    secret: z.string().openapi({ description: 'The secret in groups of four, for typing into an app' }),
    qr: z.string().openapi({ description: 'QR code as an SVG document' }),
    uri: z.string(),
  })
  .openapi('TwoStepSetup');

export const RecoveryCodesSchema = z
  .object({ ok: z.literal(true), message: z.string(), codes: z.array(z.string()) })
  .openapi('RecoveryCodes');

export const SitemapSchema = z
  .object({
    content: date.nullable().openapi({ description: 'When any website content was last saved (null: never edited)' }),
    products: z.array(z.object({ slug: z.string(), at: date.nullable() })),
  })
  .openapi('Sitemap');

/* ── Admin ───────────────────────────────────────────── */

export const EnquirySchema = z
  .object({
    id: z.int(),
    intent: z.string(),
    product: z.string(),
    quantity: z.string(),
    name: z.string(),
    company: z.string(),
    email: z.string(),
    phone: z.string(),
    country: z.string(),
    message: z.string(),
    status: EnquiryStatusSchema,
    notes: z.string(),
    ip: z.string(),
    userAgent: z.string(),
    createdAt: date,
    updatedAt: date,
  })
  .openapi('Enquiry');

export const EnquiryMessageSchema = z
  .object({
    id: z.int(),
    enquiryId: z.int(),
    kind: z.enum(['reply', 'auto']),
    subject: z.string(),
    body: z.string(),
    sentBy: z.string(),
    createdAt: date,
  })
  .openapi('EnquiryMessage');

export const DashboardSchema = z
  .object({
    newEnquiries: z.int(),
    enquiriesThisMonth: z.int(),
    publishedProducts: z.int(),
    activeSubscribers: z.int(),
    recent: z.array(EnquirySchema),
    byIntent: z.array(z.object({ intent: z.string(), n: z.int() })),
  })
  .openapi('Dashboard');

export const AdminProductSchema = PublicProductSchema.extend({
  sortOrder: z.int(),
  published: z.boolean(),
  createdAt: date,
  updatedAt: date,
}).openapi('AdminProduct');

export const ProductInputSchema = z
  .object({
    name: z.string(),
    slug: z.string().optional(),
    direction: DirectionSchema,
    category: z.string(),
    summary: z.string().optional(),
    description: z.string().optional(),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
    sortOrder: z.union([z.number(), z.string()]).optional(),
    published: z.boolean(),
    specs: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  })
  .openapi('ProductInput');

export const AdminListsSchema = z
  .object({ origins: z.array(OriginSchema), teaGrades: z.array(TeaGradeSchema), faqs: z.array(FaqSchema) })
  .openapi('AdminLists');

const FieldSchema: z.ZodType = z
  .lazy(() => z.record(z.string(), z.unknown()))
  .openapi('Field', {
    description: 'A content field (src/content/fields.ts `Field`): type, key, label, hint, max, options, fields…',
  });

export const SectionDefSchema = z
  .object({
    key: z.string(),
    title: z.string(),
    description: z.string(),
    anchor: z.string().optional(),
    hideable: z.boolean().optional(),
    fields: z.array(FieldSchema),
  })
  .openapi('SectionDef');

export const BlockDefSchema = z
  .object({
    type: z.string(),
    title: z.string(),
    description: z.string(),
    fields: z.array(FieldSchema).openapi({ description: 'All fields, including the common ones every added section has' }),
    start: z.record(z.string(), z.unknown()),
  })
  .openapi('BlockDef');

export const DefinitionsSchema = z
  .object({
    sections: z.array(SectionDefSchema),
    blocks: z.array(BlockDefSchema),
    builtInOrder: z.array(z.string()),
    everyPage: z.array(z.string()).openapi({ description: 'Sections shown on every page (menu, footer…), listed apart in the admin' }),
  })
  .openapi('ContentDefinitions');

export const LayoutRowSchema = z
  .object({
    key: z.string().openapi({ description: 'A built-in section key, or the 8-character id of an added section' }),
    title: z.string(),
    sub: z.string(),
    added: z.boolean(),
    visible: z.boolean(),
    hideable: z.boolean(),
    anchor: z.string(),
    updatedAt: date.nullable(),
  })
  .openapi('LayoutRow');

export const ContentPagesSchema = z
  .object({
    fixed: z.array(LayoutRowSchema).openapi({ description: 'Hero and announcement bar (always on top)' }),
    order: z.array(LayoutRowSchema).openapi({ description: 'Home page sections in their order' }),
    everyPage: z.array(LayoutRowSchema).openapi({ description: 'Menu, footer, general, search & sharing, 404 page' }),
    blockTypes: z.array(z.object({ type: z.string(), title: z.string(), description: z.string() })),
  })
  .openapi('ContentPages');

export const LinkGroupSchema = z
  .object({ label: z.string(), options: z.array(z.object({ value: z.string(), label: z.string() })) })
  .openapi('LinkGroup');

export const SectionDetailSchema = z
  .object({
    key: z.string().openapi({ description: 'Built-in key ("hero") or "block:<id>"' }),
    title: z.string(),
    description: z.string(),
    anchor: z.string().openapi({ description: 'Where "View on website" goes, e.g. "coffee" for /#coffee' }),
    kind: z.string().optional().openapi({ description: 'For an added section: its kind (BlockDef.type)' }),
    fields: z.array(FieldSchema),
    value: z.record(z.string(), z.unknown()),
    updatedAt: date.nullable(),
    links: z.array(LinkGroupSchema),
  })
  .openapi('SectionDetail');

export const SavedSectionSchema = z
  .object({ ok: z.literal(true), message: z.string(), data: z.record(z.string(), z.unknown()) })
  .openapi('SavedSection');
export const LayoutResultSchema = z.object({ ok: z.literal(true), message: z.string(), id: z.string().optional() }).openapi('LayoutResult');

export const MediaItemSchema = z
  .object({
    id: z.int(),
    url: z.string().openapi({ description: 'The value to store in content and products' }),
    previewUrl: z.string().openapi({ description: 'An absolute address to show the photo in the admin' }),
    name: z.string(),
    size: z.int(),
    kind: z.enum(['upload', 'static']),
    usedIn: z.array(z.string()),
  })
  .openapi('MediaItem');

export const UploadResultSchema = z
  .object({
    ok: z.boolean(),
    message: z.string(),
    items: z.array(MediaItemSchema),
    failed: z.array(z.string()).openapi({ description: 'Files that could not be added, with the reason' }),
  })
  .openapi('UploadResult');

export const EnquiryListSchema = z
  .object({
    items: z.array(EnquirySchema),
    total: z.int(),
    page: z.int(),
    pages: z.int(),
    perPage: z.int(),
    counts: z.record(z.string(), z.int()).openapi({ description: 'Enquiries per status (all, not just the filtered ones)' }),
    all: z.int(),
    intents: z
      .array(z.string())
      .openapi({ description: 'Enquiry types for the filter: those offered now, plus older ones still in the data' }),
  })
  .openapi('EnquiryList');

export const EnquiryDetailSchema = z
  .object({ enquiry: EnquirySchema, messages: z.array(EnquiryMessageSchema), mailReady: z.boolean() })
  .openapi('EnquiryDetail');

export const SubscriberSchema = z
  .object({ id: z.int(), email: z.string(), source: z.string(), createdAt: date, unsubscribedAt: date.nullable() })
  .openapi('Subscriber');

export const SubscriberListSchema = z
  .object({ items: z.array(SubscriberSchema), active: z.int(), unsubscribed: z.int() })
  .openapi('SubscriberList');

export const AdminSettingsSchema = z
  .object({ values: z.record(z.string(), z.string()), mailReady: z.boolean() })
  .openapi('AdminSettings', { description: 'All contact settings including notifyEmail; mailReady = a mail server is set up' });

export const StaffUserSchema = z
  .object({
    id: z.int(),
    email: z.string(),
    name: z.string(),
    role: RoleSchema,
    twoStep: z.boolean(),
    lastLoginAt: date.nullable(),
    createdAt: date,
  })
  .openapi('StaffUser');

export const MailSettingsSchema = z
  .object({
    source: z.enum(['admin', 'server', 'none']),
    host: z.string(),
    port: z.int(),
    user: z.string(),
    from: z.string(),
    hasPassword: z.boolean().openapi({ description: 'A password is saved (it is never sent back)' }),
    autoReply: z.boolean(),
    autoSubject: z.string(),
    autoBody: z.string(),
    notifyEmail: z.string().openapi({ description: 'Where enquiry alerts go (Settings), shown for reference' }),
    defaults: z.object({ autoSubject: z.string(), autoBody: z.string() }),
  })
  .openapi('MailSettings');

export const ActivitySchema = z
  .object({ id: z.int(), userEmail: z.string(), action: z.string(), target: z.string(), createdAt: date })
  .openapi('Activity');

export const ActivityListSchema = z
  .object({ items: z.array(ActivitySchema), total: z.int(), page: z.int(), pages: z.int(), perPage: z.int() })
  .openapi('ActivityList');

export const ErrorLogSchema = z
  .object({
    id: z.int(),
    source: z.enum(['server', 'browser']),
    message: z.string(),
    detail: z.string(),
    path: z.string(),
    count: z.int(),
    firstAt: date,
    lastAt: date,
  })
  .openapi('ErrorLogEntry');

export const SystemSchema = z
  .object({
    checks: z.array(z.object({ label: z.string(), ok: z.boolean(), text: z.string() })),
    errors: z.array(ErrorLogSchema),
    lastBackupAt: date.nullable().openapi({ description: 'When someone last downloaded a full backup' }),
  })
  .openapi('System');
