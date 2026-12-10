import { like } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { db, schema } from '../db';
import type { Enquiry } from '../db/schema';
import { env } from '../env';
import { log } from '../lib/logger';
import { unseal } from '../lib/secret';
import { adminUrl } from '../lib/utils';
import { getSettings, getSiteContent } from './data';

// Email is optional. It can be set up in the admin (Email) or with SMTP_* variables on the server;
// the admin settings win. Without either, enquiries are still saved and visible in the admin.

export const MAIL_DEFAULTS = {
  autoSubject: 'We received your enquiry — {brand}',
  autoBody: [
    'Dear {name},',
    '',
    'Thank you for your enquiry about {product}. We have received it and will reply soon.',
    '',
    'If it is urgent, you can reach us on {phone} or at {email}.',
    '',
    'Kind regards,',
    '{brand}',
  ].join('\n'),
};

export type MailConfig = {
  /** where the SMTP details come from */
  source: 'admin' | 'server' | 'none';
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  autoReply: boolean;
  autoSubject: string;
  autoBody: string;
};

export async function getMailConfig(): Promise<MailConfig> {
  const rows = await db.select().from(schema.settings).where(like(schema.settings.key, 'mail.%'));
  const s = Object.fromEntries(rows.map((r) => [r.key.slice(5), r.value]));
  const fromAdmin = !!s.host;
  const host = s.host || env.SMTP_HOST || '';
  return {
    source: fromAdmin ? 'admin' : host ? 'server' : 'none',
    host,
    port: Number(fromAdmin ? s.port : env.SMTP_PORT) || 587,
    user: fromAdmin ? s.user || '' : env.SMTP_USER || '',
    pass: fromAdmin ? unseal(s.pass) : env.SMTP_PASS || '',
    from: s.from || env.MAIL_FROM || '',
    autoReply: s.autoReply === '1',
    autoSubject: s.autoSubject || MAIL_DEFAULTS.autoSubject,
    autoBody: s.autoBody || MAIL_DEFAULTS.autoBody,
  };
}

export type MailResult = { ok: true } | { ok: false; error: string };

const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

function explain(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; message?: string };
  if (err.code === 'EAUTH' || err.responseCode === 535) return 'The mail server rejected the username or password.';
  if (err.code === 'ENOTFOUND' || err.code === 'EDNS') return 'The mail server address could not be found. Check the host name.';
  if (err.code === 'ETIMEDOUT' || err.code === 'ECONNECTION' || err.code === 'ECONNREFUSED' || err.code === 'ESOCKET') {
    return 'Could not connect to the mail server. Check the host and port.';
  }
  return `The mail server refused the message${err.message ? `: ${oneLine(err.message).slice(0, 160)}` : '.'}`;
}

async function send(msg: { to: string; subject: string; text: string; replyTo?: string }): Promise<MailResult> {
  const cfg = await getMailConfig();
  if (cfg.source === 'none') return { ok: false, error: 'Email is not set up yet.' };
  const { general } = await getSiteContent();
  try {
    const transport = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transport.sendMail({
      from: cfg.from || `${general.brand} <${cfg.user.includes('@') ? cfg.user : 'no-reply@localhost'}>`,
      to: msg.to,
      replyTo: msg.replyTo,
      subject: oneLine(msg.subject).slice(0, 200),
      text: msg.text,
    });
    return { ok: true };
  } catch (err) {
    log.warn('mail send failed', { err });
    return { ok: false, error: explain(err) };
  }
}

/** Tells the trade team about a new enquiry */
export async function sendEnquiryAlert(e: Enquiry, to: string) {
  if (!to) return;
  const lines = [
    `Interest: ${e.intent}`,
    `Product: ${e.product || '-'}`,
    `Quantity: ${e.quantity || '-'}`,
    '',
    `Name: ${e.name}`,
    `Company: ${e.company || '-'}`,
    `Email: ${e.email}`,
    `Phone: ${e.phone || '-'}`,
    `Country: ${e.country || '-'}`,
    '',
    e.message || '(no message)',
    '',
    `Open in admin: ${adminUrl(`/enquiries/${e.id}`)}`,
  ];
  await send({ to, replyTo: e.email, subject: `New enquiry: ${e.product || e.intent} — ${e.company || e.name}`, text: lines.join('\n') });
}

// Values typed by a visitor go into an email sent to an address they chose, so keep them short
// and free of links: the automatic reply must not be usable to send someone else a message.
const safe = (s: string, max = 80) =>
  oneLine(s)
    .replace(/(https?:\/\/|www\.)\S+/gi, '')
    .slice(0, max)
    .trim();

export function fillTemplate(template: string, vars: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

async function templateVars(e: Enquiry) {
  const [settings, { general }] = await Promise.all([getSettings(), getSiteContent()]);
  return {
    name: safe(e.name.split(/\s+/)[0] || 'Sir or Madam', 40),
    product: safe(e.product) || safe(e.intent).toLowerCase(),
    company: safe(e.company),
    brand: general.brand,
    phone: settings.phone,
    email: settings.email,
  };
}

/** Confirms to the buyer that the enquiry arrived (off unless switched on in the admin) */
export async function sendAutoReply(e: Enquiry) {
  const cfg = await getMailConfig();
  if (!cfg.autoReply || cfg.source === 'none') return;
  const vars = await templateVars(e);
  const subject = fillTemplate(cfg.autoSubject, vars);
  const body = fillTemplate(cfg.autoBody, vars);
  const res = await send({ to: e.email, replyTo: vars.email || undefined, subject, text: body });
  if (res.ok) await db.insert(schema.enquiryMessages).values({ enquiryId: e.id, kind: 'auto', subject, body, sentBy: 'Automatic reply' });
}

/** A reply written in the admin */
export async function sendReply(e: Enquiry, subject: string, body: string): Promise<MailResult> {
  const settings = await getSettings();
  return send({ to: e.email, replyTo: settings.email || undefined, subject, text: body });
}

export async function sendTestEmail(to: string): Promise<MailResult> {
  const { general } = await getSiteContent();
  return send({
    to,
    subject: `Test email from the ${general.brand} website`,
    text: `This is a test email from the ${general.brand} website admin.\n\nIf you are reading it, email is set up correctly: enquiry alerts and replies will be delivered.\n\n${adminUrl('/')}`,
  });
}
