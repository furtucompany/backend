// Starting content for every editable section. Anything saved in /admin/pages overrides it.
// Matched to the company profile: coffee export (Limu, Jimma, Nekemte) and palm oil, sunflower oil
// and sugar import. Tea is switched off, not deleted. EDIT in the admin as the business changes.

export const MONTHS = ['Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];

export const defaults = {
  general: {
    brand: 'Furtu',
    legalName: 'Furtu Export and Import Food Materials Wholesale Trading PLC',
    logo: 'mark',
    logoImage: '',
  },

  seo: {
    title: 'Furtu — Ethiopian green coffee export · Palm oil, sunflower oil and sugar import',
    description:
      'Furtu Export and Import Food Materials Wholesale Trading PLC exports sun-dried natural and washed Ethiopian Arabica from Limu, Jimma and Nekemte, and imports palm oil, sunflower oil and sugar.',
    ogTitle: 'Furtu — Ethiopian green coffee from Limu, Jimma and Nekemte',
    ogDescription: 'Sun-dried natural and washed Arabica for green coffee importers, shipped from Djibouti. Palm oil, sunflower oil and sugar imported for Ethiopia.',
    ogImage: '/images/slide-coffee.jpg',
    pages: {
      coffee: {
        name: 'Coffee',
        title: 'Ethiopian green coffee export — Limu, Jimma and Nekemte',
        description: 'Sun-dried natural and washed Arabica from Limu, Jimma and Nekemte (Wellega), grown at 1,400–2,100 m. Grades, samples and FOB Djibouti terms.',
      },
      tea: {
        name: 'Tea',
        title: 'Tea export and import — Ethiopian highland tea and blends for Ethiopia',
        description: 'Ethiopian black and green tea for blenders abroad, and imported tea for Ethiopian packers, hotels and shops. Grades, packing and supply.',
      },
      food: {
        name: 'Food',
        title: 'Food import — palm oil, sunflower oil and sugar',
        description: 'Furtu began as a family importer of processed food staples, and still imports palm oil, sunflower oil and sugar for the Ethiopian market.',
      },
      products: {
        name: 'Products',
        title: 'Products — green coffee export and food import',
        description: 'Washed and sun-dried natural green coffee for export, and palm oil, sunflower oil and sugar imported for Ethiopia.',
      },
      logistics: {
        name: 'Export & shipping',
        title: 'Exporting coffee from Ethiopia — process, documents and shipping',
        description: 'From sales inquiry to export in about four weeks: bank registration, quality certification, export documents and shipment through the port of Djibouti.',
      },
      quality: {
        name: 'Quality & grading',
        title: 'Quality and grading — how Ethiopian green coffee is graded',
        description: 'Screen size, moisture, density, defect points and cup quality: the standards Ethiopian export coffee is graded and certified against.',
      },
      company: {
        name: 'Company',
        title: 'About Furtu — Ethiopian coffee exporter and food importer',
        description: 'Founded in 2017 as a family importer of food staples, in coffee since 2018. Based in Melka Nono, Shagar City, Oromia, Ethiopia.',
      },
      faq: {
        name: 'Buyer FAQ',
        title: 'Buyer FAQ — samples, order size, payment and shipping',
        description: 'Samples, minimum order, letter of credit, shipping terms and documents for buying Ethiopian green coffee from Furtu.',
      },
      contact: {
        name: 'Contact',
        title: 'Contact — ask for a sample or an offer',
        description: 'Ask for a 300 g offer sample or an offer on Limu, Jimma or Nekemte coffee. Furtu, Melka Nono, Shagar City, Oromia, Ethiopia.',
      },
    },
  },

  navigation: {
    items: [
      { label: 'Coffee', link: '#coffee', menu: 'coffee' },
      { label: 'Food', link: '#food', menu: 'food' },
      { label: 'Products', link: '#products', menu: 'none' },
      { label: 'Company', link: '#company', menu: 'company' },
      { label: 'Contact', link: '#contact', menu: 'none' },
    ],
    ctaLabel: 'Request a sample',
    ctaLink: 'intent:samples',
    moreLabel: 'Learn more',
    coffeeMenu: {
      title: 'Explore coffee',
      links: [
        { label: 'Origins & grades', link: '#origins' },
        { label: 'Order & terms', link: '#terms' },
        { label: 'Quality & grading', link: '#quality' },
        { label: 'Request a sample', link: '#samples' },
      ],
      washedTitle: 'Washed',
      naturalTitle: 'Natural',
      allLabel: 'All coffee products',
    },
    teaMenu: {
      title: 'Explore tea',
      links: [
        { label: 'Tea export', link: 'tab:tea-export' },
        { label: 'Tea import', link: 'tab:tea-import' },
        { label: 'Tea products', link: 'cat:Tea' },
        { label: 'Request a sample', link: '#samples' },
      ],
      exportTitle: 'Export grades',
      importTitle: 'Imported teas',
    },
    foodMenu: {
      title: 'Food import',
      links: [
        { label: 'All import products', link: 'dir:import' },
        { label: 'Order wholesale', link: 'intent:food-import' },
      ],
      exportTitle: 'We export',
      importTitle: 'We import',
    },
    companyMenu: {
      title: 'Company',
      links: [
        { label: 'About Furtu', link: '#company' },
        { label: 'Quality & grading', link: '#quality' },
        { label: 'Export & shipping', link: '#logistics' },
        { label: 'Buyer FAQ', link: '#faq' },
      ],
      title2: 'Get in touch',
      links2: [
        { label: 'Request an offer', link: '#contact' },
        { label: 'Request a sample', link: '#samples' },
      ],
    },
    quick: [
      { label: 'Request a sample', link: '#samples' },
      { label: 'Export & shipping', link: '#logistics' },
      { label: 'Buyer FAQ', link: '#faq' },
    ],
  },

  announcement: {
    visible: false,
    text: 'Offer samples of Limu, Jimma and Nekemte coffee on request.',
    linkLabel: 'Request a sample',
    link: 'intent:samples',
  },

  hero: {
    kicker: 'Huleka Coffee Exporter',
    heading: 'From Ethiopian soil\nto your roaster.',
    sub: 'We export sun-dried natural and washed Arabica from Limu, Jimma and Nekemte, and import palm oil, sunflower oil and sugar for the Ethiopian market.',
    primaryLabel: 'Our coffees',
    primaryLink: '#coffee',
    secondaryLabel: 'Request a sample',
    secondaryLink: 'intent:samples',
    slides: [
      { image: '/images/slide-coffee.jpg', alt: 'Ripe coffee cherries', title: 'Coffee', sub: 'Sun-dried natural and washed' },
      { image: '/images/coffee.jpg', alt: 'Freshly picked coffee cherries', title: 'Origins', sub: 'Limu, Jimma and Nekemte' },
      { image: '/images/way-import.jpg', alt: 'Stacked sacks of food in a warehouse', title: 'Food import', sub: 'Palm oil, sunflower oil, sugar' },
    ],
    detailsLabel: 'Green coffee',
    detailsHeading: 'Ethiopian coffee,\nshipped green.',
    detailsWord: 'Arabica',
    details: [
      { title: 'Coffee', text: 'Ethiopian Arabica, shipped green' },
      { title: 'Origins', text: 'Limu, Jimma and Nekemte' },
      { title: 'Process', text: 'Sun-dried natural and washed' },
      { title: 'Lots', text: 'Full containers for importers and roasters' },
    ],
  },

  trade: {
    visible: true,
    label: 'What we do',
    heading: 'One trading house.\nTwo directions.',
    exportCard: {
      image: '/images/way-export.jpg',
      alt: 'Green coffee beans',
      direction: 'Export',
      title: 'From Ethiopia to the world.',
      pills: [
        { label: 'Limu, washed', link: '#origins' },
        { label: 'Jimma, sun-dried natural', link: '#origins' },
        { label: 'Nekemte, natural & washed', link: '#origins' },
      ],
      forText: 'Green coffee for importers and roasters, sold in full-container lots.',
      links: [
        { label: 'Export products', link: 'dir:export' },
        { label: 'Request samples', link: 'intent:samples' },
      ],
    },
    importCard: {
      image: '/images/way-import.jpg',
      alt: 'Stacked sacks of food in a warehouse',
      direction: 'Import',
      title: 'From the world to Ethiopia.',
      pills: [
        { label: 'Palm oil', link: 'cat:Oils' },
        { label: 'Sunflower oil', link: 'cat:Oils' },
        { label: 'Sugar', link: 'cat:Sugar' },
      ],
      forText: 'Processed food staples for the Ethiopian market, where Furtu began as a family business.',
      links: [
        { label: 'Import products', link: 'dir:import' },
        { label: 'Order wholesale', link: 'intent:food-import' },
      ],
    },
    stats: [
      { value: '2017', label: 'Founded in Ethiopia, in coffee since 2018' },
      { value: '{origins}', label: 'Coffee origins, natural and washed' },
      { value: '18–19.2 t', label: 'Green coffee per container' },
      { value: '300 g', label: 'Offer sample before every contract' },
    ],
  },

  coffee: {
    visible: true,
    label: 'Coffee export',
    heading: 'Grown high.\nTasted clean.',
    intro:
      'Ethiopia produces Arabica coffee. Grown at 1,400 to 2,100 metres, our coffees from Limu, Jimma and Nekemte are hard, dense beans with intense flavour, prepared sun-dried natural or washed.',
    // the name Furtu's coffee is traded under: a quiet line under the intro, on coffee product pages and on the 3D sack
    tradeLabel: 'Trade name',
    tradeName: 'Huleka Coffee Exporter',
    image: '/images/coffee.jpg',
    alt: 'Freshly picked coffee cherries',
    facts: [
      { title: 'Order size', text: 'One container: 18,000 to 19,200 kg of green coffee. Smaller lots of a few 60 kg bags through an importer in your country.' },
      { title: 'Samples', text: 'A 300 g offer sample with the lot documents before the contract, and a 300 g pre-shipment sample from the actual lot.' },
      { title: 'Terms', text: 'Most Ethiopian coffee is sold FOB Djibouti. FOT/FOR and C&F are also used.' },
      { title: 'Processing', text: 'Sun-dried natural: dried whole in the cherry on raised beds. Washed: pulped the same day, then washed, dried and hulled.' },
    ],
    table: { origin: 'Origin', process: 'Process', altitude: 'Altitude', grades: 'Grades', profile: 'Cup profile' },
  },

  band: {
    visible: true,
    image: '/images/jebena.jpg',
    alt: 'Coffee poured from a jebena into a small cup',
    title: 'Buna.',
    sub: 'Ethiopian coffee, grown at altitude and prepared for export by Furtu.',
  },

  tea: {
    visible: false,
    label: 'Tea export & import',
    heading: 'Tea, in both directions.',
    intro: "We ship Ethiopian highland tea to blenders abroad, and bring the world's tea home to Ethiopian packers, hotels and shops.",
    exportPanel: {
      image: '/images/tea-estate.jpg',
      alt: 'Rows of tea bushes on a hillside',
      tab: 'Export',
      title: 'Ethiopian highland tea',
      text: 'Grown in the high-rainfall southwest, plucked fresh and processed for a bright, brisk cup. Sold to blenders, packers and tea-bag manufacturers.',
      col1: 'Grade',
      col2: 'Type',
      col3: 'Best for',
    },
    importPanel: {
      image: '/images/tea-import.jpg',
      alt: 'A cup of tea among fresh leaves',
      tab: 'Import',
      title: 'Tea for Ethiopian packers, hotels and shops',
      text: 'Bought through the Mombasa auction and direct from estates, then held in Addis Ababa for call-off. Blended to your liquor, colour and price.',
      col1: 'Tea',
      col2: 'Grades',
      col3: 'Best for',
    },
    facts: [
      { title: 'Tasted, every lot', text: 'Liquor, colour and leaf appearance checked against your standard.' },
      { title: 'Blended to spec', text: 'Match an existing blend or build a new one to a price point.' },
      { title: 'Packing', text: 'Multi-wall paper sacks, palletised. Retail packs on request.' },
      { title: 'All year', text: 'Tea is plucked year round, so supply is steady across seasons.' },
    ],
  },

  food: {
    visible: true,
    label: 'Food import',
    heading: 'Where Furtu began.',
    intro: 'Furtu started as a family business importing processed food staples. We still import palm oil, sunflower oil and sugar for the Ethiopian market.',
    exportBlock: {
      direction: 'Export',
      title: '',
      linkLabel: '',
      tiles: [] as { image: string; alt: string; title: string; text: string; link: string }[],
      facts: [] as { title: string; text: string }[],
    },
    importBlock: {
      direction: 'Import',
      title: 'Imported for Ethiopia, supplied wholesale.',
      linkLabel: 'All import products',
      image: '/images/way-import.jpg',
      alt: 'Stacked sacks of food in a warehouse',
      catalog: [
        { title: 'Palm oil', text: 'Processed palm oil for the Ethiopian market.', link: 'cat:Oils' },
        { title: 'Sunflower oil', text: 'Processed sunflower oil for the Ethiopian market.', link: 'cat:Oils' },
        { title: 'Sugar', text: 'Sugar for the Ethiopian market.', link: 'cat:Sugar' },
      ],
      serveTitle: 'Who we supply',
      serve: [] as { title: string; text: string }[],
      steps: [] as { title: string; text: string }[],
    },
    supplier: {
      visible: false,
      title: 'Producer or exporter abroad?',
      text: 'Send us your product list and certificates for palm oil, sunflower oil or sugar.',
      button: 'Become a supplier',
    },
  },

  products: {
    visible: true,
    label: 'Product catalog',
    heading: 'Everything we trade, in one place.',
    intro: 'Filter by direction or category, then open any product for its full specification and request a quote.',
    emptyText: 'No products match. Try another filter, or contact us.',
    specNote: 'Specifications are indicative. Final specs are confirmed in each contract.',
    quoteButton: 'Request a quote',
    sampleButton: 'Sample or spec sheet',
    pageLabel: 'Request a quote',
    pageIntro: 'Tell us the quantity, destination and timing, and we will come back to you with an offer.',
    relatedLabel: 'Related',
    relatedHeading: 'You might also need.',
    allLabel: 'All',
    exportLabel: 'Export',
    importLabel: 'Import',
    searchPlaceholder: 'Search products or HS code',
    detailsLabel: 'Details',
    fullSpecLabel: 'Full spec sheet',
    contactLabel: 'Contact us',
    homeLabel: 'Home',
  },

  logistics: {
    visible: true,
    label: 'Export & shipping',
    heading: 'From inquiry to export\nin about four weeks.',
    image: '/images/port.jpg',
    alt: 'Container ship being loaded at a port at dusk',
    calendar: {
      visible: false,
      title: 'Export calendar',
      note: 'Indicative. Timing varies by region and season.',
      rows: [
        { label: 'Coffee harvest', bars: [{ color: 'coffee', from: 'Oct', to: 'Jan', soft: false, note: 'October to January' }] },
        { label: 'Coffee shipments', bars: [{ color: 'coffee', from: 'Jan', to: 'Aug', soft: true, note: 'January to August' }] },
      ],
      keySolid: 'Harvest',
      keySoft: 'Shipments',
    },
    route: {
      visible: true,
      title: 'The road to Djibouti',
      text: 'Once the export contract is registered, the lot is certified and the papers are in order, the coffee is transported to the port of Djibouti and shipped. Sold FOB Djibouti, the importer takes control on arrival in their home port.',
      stops: [
        { title: 'Melka Nono', text: 'Shagar City, Oromia' },
        { title: 'Quality & papers', text: 'Certification, bank, export permit' },
        { title: 'Port of Djibouti', text: 'Port of loading' },
        { title: 'Your port', text: 'With your freight forwarder' },
      ],
      exportLine: 'Export: green coffee, sun-dried natural and washed',
      importLine: 'Import: palm oil, sunflower oil and sugar',
      incoterms: ['FOB Djibouti', 'FOT / FOR', 'C&F'],
    },
  },

  quality: {
    visible: true,
    label: 'Quality & grading',
    heading: 'Every lot sorted,\ngraded and cupped.',
    intro: 'Ethiopian coffee carries a region of origin and a grade from 1 to 9, set by visual defects and cup quality. Grades 1–2 are specialty; 3–9 are commercial.',
    pillars: [
      { title: 'Green bean', items: ['Screen size above 14 for over 90% of beans', 'Moisture below 11.5%', 'Bean density 0.68 g/ml', 'Bold, uniform shape; bluish-green colour; clean odour'] },
      { title: 'Defect points', items: ['Grade 1: 0–3', 'Grade 2: 4–12', 'Grade 3: 13–25', 'Grade 4: 26–45', 'Grade 5: 46–86'] },
      { title: 'Cup quality, all grades', items: ['Cleanliness: clean', 'Acidity: medium to pointed', 'Body: medium to full', 'Flavour: medium to good', 'Overall: medium to good'] },
      { title: 'Export documents', items: ['Quality certificate, Coffee Quality Liquoring and Inspection Centre', 'Certificate of origin, Chamber of Commerce', 'Export permit and customs declaration', 'EUR.1 for EU buyers; GSP Form A where preferences apply'] },
    ],
    standards: ['Quality certificate', 'Certificate of origin', 'Export permit', 'EUR.1 movement certificate', 'GSP Form A', 'Letter of credit'],
  },

  samples: {
    visible: true,
    heading: 'Test it before you commit.',
    text: 'We send a 300 g offer sample of green coffee with the lot documents, and a 300 g pre-shipment sample from the actual lot before it ships.',
    button: 'Request samples',
    image: '/images/cta.jpg',
  },

  company: {
    visible: true,
    label: 'Company',
    heading: 'A family business,\nnow a coffee exporter.',
    image: '/images/company.jpg',
    alt: 'Green terraced hills of the Ethiopian highlands',
    profile: [
      { term: 'Registered name', value: 'Furtu Export and Import Food Materials Wholesale Trading PLC' },
      { term: 'Founded', value: '2017, as a family importer of processed food staples. In coffee since 2018.' },
      { term: 'Address', value: 'Melka Nono, Shagar City, Oromia, Ethiopia' },
      { term: 'Phone', value: '+251 910 033 485 · +251 911 894 111 · +251 989 999 328' },
      { term: 'We export', value: 'Green coffee: sun-dried natural and washed Arabica from Limu, Jimma and Nekemte' },
      { term: 'We import', value: 'Palm oil, sunflower oil and sugar' },
      { term: 'Investing in', value: 'Quality coffee processing, storage and export' },
      { term: 'Our mission', value: 'A worldwide brand through modern processing, with standard quality at premium prices. We value human development, equal opportunity and inclusion.' },
    ],
  },

  faq: {
    visible: true,
    label: 'Buyer FAQ',
    heading: 'Questions buyers ask.',
  },

  contact: {
    label: 'Contact',
    heading: "Let's talk business.",
    intro: 'Tell us the origin, process and grade you are looking for, how much and when.',
    types: [
      { label: 'Buying Ethiopian green coffee', use: 'coffee-export' },
      { label: 'Requesting a coffee sample', use: 'samples' },
      { label: 'Buying palm oil, sunflower oil or sugar (in Ethiopia)', use: 'food-import' },
      { label: 'Something else', use: 'other' },
    ],
    productPlaceholder: 'e.g. Limu, washed',
    quantityPlaceholder: 'e.g. 1 container',
    form: {
      intent: 'I’m interested in',
      product: 'Product',
      quantity: 'Quantity',
      name: 'Name',
      company: 'Company',
      email: 'Email',
      phone: 'Phone or WhatsApp',
      country: 'Country',
      message: 'Details: destination, terms, timing',
    },
    emailLabel: 'Email',
    phoneLabel: 'Phone',
    officeLabel: 'Office',
    hoursLabel: 'Hours',
    whatsappLabel: 'Chat with us',
    button: 'Send request',
    success: 'Thanks. We have your request and will reply soon.',
  },

  footer: {
    tagline: 'Ethiopian green coffee for the world.\nFood staples for Ethiopia.',
    showContact: true,
    clockLabel: 'Addis Ababa',
    columns: [
      {
        title: 'Export',
        links: [
          { label: 'Green coffee', link: '#coffee' },
          { label: 'Origins & grades', link: '#origins' },
          { label: 'Request a sample', link: '#samples' },
        ],
      },
      {
        title: 'Import',
        links: [
          { label: 'Palm oil & sunflower oil', link: 'cat:Oils' },
          { label: 'Sugar', link: 'cat:Sugar' },
          { label: 'Import products', link: 'dir:import' },
        ],
      },
      {
        title: 'Company',
        links: [
          { label: 'About', link: '#company' },
          { label: 'Quality', link: '#quality' },
          { label: 'Export & shipping', link: '#logistics' },
          { label: 'FAQ', link: '#faq' },
          { label: 'Contact', link: '#contact' },
        ],
      },
    ],
    newsletterVisible: true,
    newsletterTitle: 'Market updates',
    newsletterText: 'New crop and offers on Ethiopian green coffee, a few times a year.',
    newsletterPlaceholder: 'Email address',
    region: 'Ethiopia · English',
    backToTop: 'Back to top',
    bigLogo: true,
  },

  notFound: {
    heading: 'We couldn’t find that page.',
    text: 'It may have moved, or the product is no longer listed. Browse the catalog or contact us.',
    buttons: [
      { label: 'Browse products', link: '#products' },
      { label: 'Contact us', link: '#contact' },
    ],
    linksTitle: 'Or go straight to',
  },
};

export type SiteContent = typeof defaults;
export type SectionKey = keyof SiteContent;
