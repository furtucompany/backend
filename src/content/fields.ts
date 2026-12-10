// The building blocks of editable content. A section is described by a list of fields;
// the admin editor renders them, and clean() validates whatever comes back.

type Base = { key: string; label: string; hint?: string };
export type Field =
  | (Base & { type: 'text'; max?: number; placeholder?: string })
  | (Base & { type: 'textarea'; max?: number; rows?: number })
  | (Base & { type: 'toggle' })
  | (Base & { type: 'select'; options: { value: string; label: string }[] })
  | (Base & { type: 'image' })
  | (Base & { type: 'link' })
  | (Base & { type: 'strings'; max?: number; itemLabel?: string })
  | (Base & { type: 'list'; fields: Field[]; max?: number; itemLabel?: string; titleKey?: string })
  | (Base & { type: 'group'; fields: Field[] });

export type SectionDef = {
  key: string;
  title: string;
  description: string;
  /** #anchor on the home page, for the "View on site" link */
  anchor?: string;
  /** can be switched off from the admin */
  hideable?: boolean;
  fields: Field[];
};

// field helpers, to keep section definitions readable
export const text = (key: string, label: string, extra: { hint?: string; max?: number; placeholder?: string } = {}): Field => ({ type: 'text', key, label, ...extra });
export const area = (key: string, label: string, extra: { hint?: string; max?: number; rows?: number } = {}): Field => ({ type: 'textarea', key, label, ...extra });
export const toggle = (key: string, label: string, hint?: string): Field => ({ type: 'toggle', key, label, hint });
export const select = (key: string, label: string, options: (string | { value: string; label: string })[], hint?: string): Field => ({
  type: 'select',
  key,
  label,
  hint,
  options: options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)),
});
export const image = (key: string, label: string, hint?: string): Field => ({ type: 'image', key, label, hint });
export const link = (key: string, label: string, hint?: string): Field => ({ type: 'link', key, label, hint });
export const strings = (key: string, label: string, extra: { hint?: string; max?: number; itemLabel?: string } = {}): Field => ({ type: 'strings', key, label, ...extra });
export const list = (key: string, label: string, fields: Field[], extra: { hint?: string; max?: number; itemLabel?: string; titleKey?: string } = {}): Field => ({
  type: 'list',
  key,
  label,
  fields,
  ...extra,
});
export const group = (key: string, label: string, fields: Field[], hint?: string): Field => ({ type: 'group', key, label, fields, hint });

/**
 * Where uploaded photos live: the public address of the storage bucket (S3_PUBLIC_URL), set once by
 * the API at startup. Empty = absolute photo addresses are refused.
 */
let uploadBase = '';
export function setUploadBase(url: string) {
  uploadBase = url.replace(/\/+$/, '');
}
export const getUploadBase = () => uploadBase;

/**
 * Photos may only come from the media library: the photos bundled with the website (/images/...)
 * or uploads in the storage bucket (`${S3_PUBLIC_URL}/uploads/...`).
 */
export const isSafeImage = (v: string) =>
  ((/^\/images\/[A-Za-z0-9._/-]+$/.test(v) ||
    (!!uploadBase && v.startsWith(`${uploadBase}/`) && /^[A-Za-z0-9._/-]+$/.test(v.slice(uploadBase.length + 1)))) &&
    !v.includes('..'));

/**
 * Links an editor can choose:
 *   #section            a section of the home page
 *   cat:Pulses          the product catalog filtered to a category
 *   dir:export|import   the product catalog filtered by direction
 *   tab:tea-export      the tea section on a tab
 *   intent:samples      the quote form, with an enquiry type preselected
 *   /path, https://…, mailto:…, tel:…
 */
export const isSafeLink = (v: string) =>
  v === '' ||
  /^#[A-Za-z][\w-]*$/.test(v) ||
  /^cat:[^<>"]{1,40}$/.test(v) ||
  /^dir:(export|import)$/.test(v) ||
  /^tab:tea-(export|import)$/.test(v) ||
  /^intent:[a-z-]{1,30}$/.test(v) ||
  /^\/(?!\/)[^\s<>"]*$/.test(v) ||
  /^(https?:\/\/|mailto:|tel:)[^\s<>"]+$/i.test(v);

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : null);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

/**
 * Returns a copy of `input` containing only what the fields allow, falling back to `fallback`
 * for anything missing or invalid. Used both when saving (untrusted input) and when reading
 * (so content saved before a field existed still gets that field's default).
 */
export function clean(fields: Field[], input: unknown, fallback: unknown): Obj {
  const src = obj(input);
  const def = obj(fallback);
  const out: Obj = {};
  for (const f of fields) {
    const v = src[f.key];
    const d = def[f.key];
    switch (f.type) {
      case 'text':
        out[f.key] = str(v, f.max ?? 300)?.replace(/\n/g, ' ') ?? d ?? '';
        break;
      case 'textarea':
        out[f.key] = str(v, f.max ?? 3000) ?? d ?? '';
        break;
      case 'toggle':
        out[f.key] = typeof v === 'boolean' ? v : (d ?? false);
        break;
      case 'select':
        out[f.key] = typeof v === 'string' && f.options.some((o) => o.value === v) ? v : (d ?? f.options[0]?.value ?? '');
        break;
      case 'image': {
        const s = str(v, 300);
        out[f.key] = s === null ? (d ?? '') : s === '' || isSafeImage(s) ? s : '';
        break;
      }
      case 'link': {
        const s = str(v, 300);
        out[f.key] = s === null ? (d ?? '') : isSafeLink(s) ? s : '';
        break;
      }
      case 'strings':
        out[f.key] = Array.isArray(v)
          ? v
              .map((x) => str(x, 300))
              .filter((x): x is string => !!x)
              .slice(0, f.max ?? 40)
          : (d ?? []);
        break;
      case 'list':
        out[f.key] = Array.isArray(v) ? v.slice(0, f.max ?? 40).map((item) => clean(f.fields, item, {})) : (d ?? []);
        break;
      case 'group':
        out[f.key] = clean(f.fields, v, d);
        break;
    }
  }
  return out;
}

/** An empty item for a list field */
export function blank(fields: Field[]): Obj {
  return clean(fields, {}, {});
}
