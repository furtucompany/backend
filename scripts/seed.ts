/**
 * Fills an empty database with the starting catalogue, lists, contact settings, the photos that
 * ship with the website, and the first administrator. Idempotent: it only fills empty tables and
 * never overwrites anything, so it is safe to run on every deploy.
 *   npm run db:seed              (development)
 *   node dist/scripts/seed.js    (production container, SEED_ON_START=true)
 *
 * Website text is not copied into the database: sections nobody has edited are served from the
 * defaults in src/content/defaults.ts, exactly as before.
 */
import '../src/config/load-dotenv';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { count } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';

async function main() {
  const { db, schema, sql } = await import('../src/db');
  const { seedProducts, seedOrigins, seedTeaGrades, seedFaqs, seedSettings } = await import('../src/db/seed-data');
  const { STATIC_MEDIA } = await import('../src/db/static-media');
  const isEmpty = async (t: PgTable) => (await db.select({ n: count() }).from(t))[0].n === 0;

  try {
    if (await isEmpty(schema.products)) {
      await db.insert(schema.products).values(seedProducts.map((p, i) => ({ ...p, sortOrder: i })));
      console.log(`✓ ${seedProducts.length} products`);
    }
    if (await isEmpty(schema.origins)) {
      await db.insert(schema.origins).values(seedOrigins.map((o, i) => ({ ...o, sortOrder: i })));
      console.log(`✓ ${seedOrigins.length} coffee origins`);
    }
    if (await isEmpty(schema.teaGrades)) {
      await db.insert(schema.teaGrades).values(seedTeaGrades.map((t, i) => ({ ...t, sortOrder: i })));
      console.log(`✓ ${seedTeaGrades.length} tea grades`);
    }
    if (await isEmpty(schema.faqs)) {
      await db.insert(schema.faqs).values(seedFaqs.map((f, i) => ({ ...f, sortOrder: i })));
      console.log(`✓ ${seedFaqs.length} FAQs`);
    }
    const settings = await db
      .insert(schema.settings)
      .values(Object.entries(seedSettings).map(([key, value]) => ({ key, value })))
      .onConflictDoNothing()
      .returning();
    if (settings.length) console.log(`✓ ${settings.length} settings`);

    // the photos that ship with the website, so they can be picked in the media library
    const known = new Set((await db.select({ url: schema.media.url }).from(schema.media)).map((m) => m.url));
    const fresh = STATIC_MEDIA.filter((m) => !known.has(m.url)).map((m) => ({ ...m, kind: 'static' as const }));
    if (fresh.length) {
      await db.insert(schema.media).values(fresh);
      console.log(`✓ ${fresh.length} website photos added to the media library`);
    }

    if (await isEmpty(schema.users)) {
      const email = (process.env.SEED_ADMIN_EMAIL || 'admin@furtutrading.com').trim().toLowerCase();
      const generated = !process.env.SEED_ADMIN_PASSWORD;
      const password = process.env.SEED_ADMIN_PASSWORD || randomBytes(12).toString('base64url');
      if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters');
      await db.insert(schema.users).values({ email, name: 'Administrator', role: 'admin', passwordHash: await bcrypt.hash(password, 12) });
      console.log(`✓ administrator created: ${email}`);
      if (generated) console.log(`  temporary password: ${password}  (change it in the admin: Account)`);
    }
    console.log('✓ seed complete');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('✗ seed failed', err);
  process.exit(1);
});
