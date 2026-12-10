/**
 * Manage admin logins from the command line (for when nobody can sign in):
 *
 *   npm run staff -- list
 *   npm run staff -- add <email> "<Full Name>" [admin|editor]
 *   npm run staff -- reset-password <email>
 *   npm run staff -- reset-two-step <email>
 *
 * In the production container:  node dist/scripts/staff.js <command> …
 * `add` and `reset-password` print a new random password once; share it privately.
 * Resetting a password or two-step login also signs that person out everywhere.
 */
import '../src/config/load-dotenv';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { asc, eq, sql as dsql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { dbSsl } from '../src/config/db-ssl';
import * as schema from '../src/db/schema';

/** 16 characters from an unambiguous alphabet (no 0/O, 1/l/I) */
const newPassword = () => {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(16), (b) => abc[b % abc.length]).join('');
};

function usage(): never {
  console.log(`Usage:
  npm run staff -- list
  npm run staff -- add <email> "<Full Name>" [admin|editor]
  npm run staff -- reset-password <email>
  npm run staff -- reset-two-step <email>`);
  process.exit(1);
}

async function main() {
  const [cmd, emailArg, name = '', role = 'admin'] = process.argv.slice(2);
  // its own connection, so only DATABASE_URL (and DATABASE_SSL) are needed
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const sql = postgres(process.env.DATABASE_URL, { max: 1, ssl: dbSsl(), onnotice: () => {} });
  const db = drizzle(sql, { schema });
  const u = schema.users;
  const email = emailArg?.trim().toLowerCase();
  const find = async () => {
    if (!email) usage();
    const row = await db.query.users.findFirst({ where: eq(u.email, email) });
    if (!row) throw new Error(`No user with the email ${email}`);
    return row;
  };
  try {
    if (cmd === 'list') {
      const rows = await db.select().from(u).orderBy(asc(u.createdAt));
      if (!rows.length) console.log('No staff users.');
      for (const r of rows) console.log(`${r.role.padEnd(6)}  ${r.email.padEnd(34)}  ${r.totpSecret ? '2-step ' : '       '} ${r.name}`);
    } else if (cmd === 'add') {
      if (!email || !/^\S+@\S+\.\S+$/.test(email) || (role !== 'admin' && role !== 'editor')) usage();
      if (await db.query.users.findFirst({ where: eq(u.email, email) })) throw new Error(`${email} already exists`);
      const password = newPassword();
      await db.insert(u).values({ email, name, role, passwordHash: await bcrypt.hash(password, 12) });
      console.log(`✓ ${role} added: ${email}\n  password: ${password}`);
    } else if (cmd === 'reset-password') {
      const row = await find();
      const password = newPassword();
      await db
        .update(u)
        .set({ passwordHash: await bcrypt.hash(password, 12), sessionVersion: dsql`${u.sessionVersion} + 1` })
        .where(eq(u.id, row.id));
      console.log(`✓ password reset for ${row.email} (signed out everywhere)\n  password: ${password}`);
    } else if (cmd === 'reset-two-step') {
      const row = await find();
      await db
        .update(u)
        .set({ totpSecret: '', totpLastStep: 0, recoveryCodes: [], sessionVersion: dsql`${u.sessionVersion} + 1` })
        .where(eq(u.id, row.id));
      console.log(`✓ two-step login turned off for ${row.email}; they sign in with their password and can set it up again`);
    } else usage();
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error(`✗ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
