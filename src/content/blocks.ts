import { area, image, link, list, select, strings, text, toggle, type Field } from './fields';

// Sections an editor can add to the home page from the admin (Website content → Add section).
// Each kind reuses the site's own styles, so a new section looks like it was always there.
// Saved in site_content as "block:<id>"; the order of the page is saved as "layout".

const labelLink = [text('label', 'Label', { max: 60 }), link('link', 'Goes to')];
const buttons = list('buttons', 'Buttons', labelLink, { max: 2, itemLabel: 'button', titleKey: 'label' });
const head = [text('label', 'Small label', { max: 60 }), area('heading', 'Heading', { rows: 2, max: 200, hint: 'Press Enter for a line break.' })];
const intro = area('intro', 'Intro', { rows: 3, max: 600 });
const photo = [image('image', 'Photo'), text('alt', 'Photo description', { max: 160, hint: 'What the photo shows, for screen readers and Google.' })];

const BACKGROUNDS = [
  { value: 'white', label: 'White' },
  { value: 'grey', label: 'Light grey' },
  { value: 'dark', label: 'Black' },
];

/** Settings every added section has, shown first in its editor */
export const BLOCK_COMMON: Field[] = [
  toggle('visible', 'Show this section on the website'),
  text('name', 'Name in the admin', { max: 60, hint: 'Only you see this. Leave empty to use the heading.' }),
  text('anchor', 'Link name', {
    max: 40,
    hint: 'Lets buttons and the menu link here, e.g. "certificates" makes the address /#certificates. Letters, numbers and dashes.',
  }),
];

export type BlockDef = {
  type: string;
  title: string;
  description: string;
  /** offers the White / Grey / Black choice */
  background: boolean;
  fields: Field[];
  /** starting content when the section is added */
  start: Record<string, unknown>;
};

export const BLOCKS: BlockDef[] = [
  {
    type: 'text',
    title: 'Text',
    description: 'A heading with a few paragraphs and up to two buttons.',
    background: true,
    fields: [
      ...head,
      area('text', 'Text', { rows: 6, max: 4000, hint: 'Leave an empty line between paragraphs.' }),
      select('align', 'Alignment', [
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Centred' },
      ]),
      buttons,
    ],
    start: { heading: 'New section', text: 'Write a short paragraph here.', align: 'left', buttons: [] },
  },
  {
    type: 'split',
    title: 'Photo and text',
    description: 'A photo beside a heading, text, a list of points and buttons.',
    background: true,
    fields: [
      ...photo,
      select('side', 'Photo on the', [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ]),
      ...head,
      area('text', 'Text', { rows: 4, max: 2000, hint: 'Leave an empty line between paragraphs.' }),
      strings('points', 'Points', { max: 10, itemLabel: 'point' }),
      buttons,
    ],
    start: { image: '/images/company.jpg', alt: '', side: 'left', heading: 'New section', text: 'Write a short paragraph here.', points: [], buttons: [] },
  },
  {
    type: 'cards',
    title: 'Cards',
    description: 'A row of cards, with or without photos. Good for products, services or reasons to buy.',
    background: true,
    fields: [
      ...head,
      intro,
      select('columns', 'Cards per row', ['2', '3', '4']),
      list('cards', 'Cards', [...photo, text('title', 'Title', { max: 80 }), area('text', 'Text', { rows: 2, max: 400 }), link('link', 'Goes to')], {
        max: 12,
        itemLabel: 'card',
        titleKey: 'title',
        hint: 'Cards without a photo show as plain text columns.',
      }),
    ],
    start: {
      heading: 'New section',
      columns: '3',
      cards: [
        { title: 'First card', text: 'A sentence or two.' },
        { title: 'Second card', text: 'A sentence or two.' },
        { title: 'Third card', text: 'A sentence or two.' },
      ],
    },
  },
  {
    type: 'stats',
    title: 'Numbers',
    description: 'A row of large figures with short captions.',
    background: true,
    fields: [...head, list('stats', 'Numbers', [text('value', 'Number', { max: 20 }), text('label', 'Caption', { max: 120 })], { max: 4, itemLabel: 'number', titleKey: 'label' })],
    start: { heading: 'New section', stats: [{ value: '10+', label: 'Caption' }, { value: '25', label: 'Caption' }, { value: '100%', label: 'Caption' }] },
  },
  {
    type: 'steps',
    title: 'Steps',
    description: 'Numbered steps, for how ordering, shipping or supplying works.',
    background: true,
    fields: [...head, intro, list('steps', 'Steps', [text('title', 'Title', { max: 80 }), area('text', 'Text', { rows: 2, max: 400 })], { max: 6, itemLabel: 'step', titleKey: 'title' })],
    start: { heading: 'New section', steps: [{ title: 'First step', text: 'What happens.' }, { title: 'Second step', text: 'What happens.' }, { title: 'Third step', text: 'What happens.' }] },
  },
  {
    type: 'faq',
    title: 'Questions and answers',
    description: 'Questions that open to show the answer.',
    background: true,
    fields: [...head, list('items', 'Questions', [text('question', 'Question', { max: 200 }), area('answer', 'Answer', { rows: 3, max: 2000 })], { max: 20, itemLabel: 'question', titleKey: 'question' })],
    start: { heading: 'New section', items: [{ question: 'A question buyers ask?', answer: 'The answer.' }] },
  },
  {
    type: 'table',
    title: 'Table',
    description: 'A simple table, such as grades, prices or shipping times.',
    background: true,
    fields: [
      ...head,
      intro,
      strings('columns', 'Column headings', { max: 8, itemLabel: 'column' }),
      list('rows', 'Rows', [strings('cells', 'Cells, in column order', { max: 8, itemLabel: 'cell' })], { max: 40, itemLabel: 'row' }),
      text('note', 'Note under the table', { max: 200 }),
    ],
    start: { heading: 'New section', columns: ['Product', 'Detail'], rows: [{ cells: ['First row', 'Detail'] }] },
  },
  {
    type: 'badges',
    title: 'Badges',
    description: 'A row of ticked labels, for certificates, standards or markets.',
    background: true,
    fields: [...head, intro, strings('items', 'Badges', { max: 20, itemLabel: 'badge' })],
    start: { heading: 'New section', items: ['First badge', 'Second badge'] },
  },
  {
    type: 'band',
    title: 'Photo band',
    description: 'A full-width photo with a large title.',
    background: false,
    fields: [...photo, text('title', 'Title', { max: 80 }), area('sub', 'Text', { rows: 2, max: 300 })],
    start: { image: '/images/jebena.jpg', alt: '', title: 'New section', sub: '' },
  },
  {
    type: 'banner',
    title: 'Banner with button',
    description: 'A dark rounded banner with a heading and one button, like the samples banner.',
    background: false,
    fields: [text('heading', 'Heading', { max: 120 }), area('text', 'Text', { rows: 2, max: 300 }), text('button', 'Button label', { max: 40 }), link('link', 'Button goes to'), image('image', 'Background photo')],
    start: { heading: 'New section', text: '', button: 'Contact us', link: '#contact', image: '/images/cta.jpg' },
  },
];

export const blockByType = (type: string) => BLOCKS.find((b) => b.type === type);

/** The full field list for a kind of section, including the shared settings */
export function blockFields(def: BlockDef): Field[] {
  const bg = def.background ? [select('background', 'Background', BACKGROUNDS)] : [];
  return [...BLOCK_COMMON, ...bg, ...def.fields];
}

export type Block = { id: string; type: string; visible: boolean; name: string; anchor: string; background?: string } & Record<string, unknown>;

/** The anchor a section answers to: the editor's link name, or one made from its id */
export const blockAnchor = (b: { id: string; anchor?: string }) => b.anchor || `section-${b.id}`;

/** What to call a section in the admin */
export const blockName = (b: Block) => b.name || String(b.heading || b.title || '').split('\n')[0] || blockByType(b.type)?.title || 'Section';

/** Turns whatever the editor typed into a safe anchor: "Our Certificates!" → "our-certificates" */
export const slugAnchor = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^(\d)/, 's-$1')
    .slice(0, 40);

/** The built-in sections of the home page, in their original order. Hero and announcement stay on top. */
export const BUILT_IN_ORDER = ['trade', 'coffee', 'band', 'tea', 'food', 'products', 'logistics', 'quality', 'samples', 'company', 'faq', 'contact'];
