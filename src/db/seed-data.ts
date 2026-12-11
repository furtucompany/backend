// Starting content, matched to the company profile. Everything here is editable in /admin.
// EDIT: confirm every grade, HS code and specification against how Furtu actually trades.
import type { Spec } from './schema';

type SeedProduct = {
  slug: string;
  name: string;
  direction: 'export' | 'import';
  category: string;
  summary: string;
  image: string;
  imageAlt: string;
  specs: Spec[];
};

const s = (...pairs: [string, string][]): Spec[] => pairs.map(([label, value]) => ({ label, value }));

export const seedProducts: SeedProduct[] = [
  // ---------- Export ----------
  {
    slug: 'green-coffee-washed', name: 'Green coffee, washed', direction: 'export', category: 'Coffee',
    summary: 'Limu and Nekemte. Well balanced, spicy and winy, with good acidity.',
    image: '/images/p/coffee-washed.jpg', imageAlt: 'Washed green coffee beans',
    specs: s(['Origins', 'Limu, Nekemte'], ['Altitude', '1,400–2,100 m'], ['HS code', '0901.11'], ['Packing', '60 kg bags'], ['Moisture', 'Below 11.5%'], ['Container', '18,000–19,200 kg']),
  },
  {
    slug: 'green-coffee-natural', name: 'Green coffee, natural', direction: 'export', category: 'Coffee',
    summary: 'Jimma and Nekemte, sun-dried. Spicy and winy, with a wild fruity finish.',
    image: '/images/p/coffee-natural.jpg', imageAlt: 'Natural process coffee beans',
    specs: s(['Origins', 'Jimma, Nekemte'], ['Grades', 'Jimma A, Jimma B'], ['Altitude', '1,400–2,100 m'], ['HS code', '0901.11'], ['Packing', '60 kg bags'], ['Moisture', 'Below 11.5%'], ['Container', '18,000–19,200 kg']),
  },

  // ---------- Import ----------
  {
    slug: 'edible-oils', name: 'Palm oil & sunflower oil', direction: 'import', category: 'Oils',
    summary: 'Processed palm oil and sunflower oil for the Ethiopian market.',
    image: '/images/p/oil.jpg', imageAlt: 'Cooking oil being poured',
    specs: s(['Types', 'Palm oil, sunflower oil'], ['HS code', '1511.90, 1512.19']),
  },
  {
    slug: 'refined-white-sugar', name: 'Sugar', direction: 'import', category: 'Sugar',
    summary: 'Sugar for the Ethiopian market.',
    image: '/images/p/sugar.jpg', imageAlt: 'White sugar',
    specs: s(['HS code', '1701.99']),
  },
];

export const seedOrigins = [
  { name: 'Limu', process: 'Washed', altitude: '1,400–2,100 m', grades: 'Premium washed', profile: 'Well balanced, spicy, winy' },
  { name: 'Jimma', process: 'Natural', altitude: '1,400–2,100 m', grades: 'Jimma A, Jimma B', profile: 'Spicy, winy, medium acidity' },
  { name: 'Nekemte', process: 'Natural, Washed', altitude: '1,700–2,100 m', grades: 'Per lot', profile: 'Good acidity, medium body, wild fruity finish' },
];

export const seedTeaGrades = [
  { direction: 'export' as const, grade: 'BP1', type: 'Broken Pekoe 1', bestFor: 'Strong liquor, blends and loose packs' },
  { direction: 'export' as const, grade: 'PF1', type: 'Pekoe Fannings 1', bestFor: 'Fast, bright infusion for tea bags' },
  { direction: 'export' as const, grade: 'PD', type: 'Pekoe Dust', bestFor: 'Deep colour, catering and vending' },
  { direction: 'export' as const, grade: 'D1', type: 'Dust 1', bestFor: 'Value tea bags' },
  { direction: 'export' as const, grade: 'OP, BOP, FBOP', type: 'Orthodox leaf', bestFor: 'Loose-leaf and speciality blends' },
  { direction: 'export' as const, grade: 'Green', type: 'Loose leaf, bulk', bestFor: 'Green tea packers' },
  { direction: 'import' as const, grade: 'Kenyan CTC', type: 'BP1, PF1, PD', bestFor: 'Local packers and tea bags' },
  { direction: 'import' as const, grade: 'Ceylon orthodox', type: 'BOP, BOPF', bestFor: 'Hotels and premium loose tea' },
  { direction: 'import' as const, grade: 'Chinese green', type: 'Chunmee, Gunpowder', bestFor: 'Green tea retail packs' },
  { direction: 'import' as const, grade: 'Herbal & spiced', type: 'Hibiscus, mint, ginger, cinnamon', bestFor: 'Cafés, hotels and supermarkets' },
];

export const seedFaqs = [
  { question: 'What is your minimum order?', answer: 'One container: 18,000 to 19,200 kg of green coffee. If you need a few 60 kg bags, buy through an importer in your country.' },
  { question: 'How do I pay?', answer: 'By letter of credit. After we agree the contract, your bank opens the L/C and we register the contract with our bank.' },
  { question: 'Which terms do you sell on?', answer: 'Most Ethiopian coffee is sold FOB Djibouti. FOT/FOR and C&F are also used. With FOB, your freight forwarder takes the coffee from the port of Djibouti.' },
  { question: 'Can I get samples before I buy?', answer: 'Yes. We send a 300 g offer sample with the lot details before the contract, and a 300 g pre-shipment sample from the actual lot before it ships.' },
  { question: 'How long does an export take?', answer: 'At least four weeks from sales inquiry to export, covering the contract, bank registration, quality certification and export documents.' },
  { question: 'Which documents come with the coffee?', answer: 'Quality certificate, certificate of origin, export permit and customs declaration, EUR.1 for EU buyers or GSP Form A where it applies, and the documents your letter of credit asks for.' },
];

// Contact details from the company profile. EDIT in /admin/settings.
export const seedSettings: Record<string, string> = {
  email: 'furtuexport@gmail.com',
  phone: '+251 98 999 9328, +251 91 003 3485, +251 91 189 4111',
  whatsapp: '251989999328',
  address: 'Melka Nono, Shagar City, Oromia, Ethiopia',
  hours: '',
  notifyEmail: '',
  linkedin: '',
  facebook: '',
  telegram: '',
};
