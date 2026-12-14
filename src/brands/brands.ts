import type { Rgb } from '@/core/color';

/**
 * Invented sponsors for banners, gantries, big screens, cars and team kit. Every one is an original
 * Azerbaijani-style name with its own palette and emblem: none parodies, respells or sounds like a real
 * company, and none borrows a real brand's colours or mark (the test keeps a list of real marks and checks
 * every name against it). The categories are the usual paddock ones; the brands behind them are made up.
 */

export const CATEGORIES = [
  'energy drink',
  'extreme energy',
  'fuel',
  'motor oil',
  'tyres',
  'watches',
  'bank',
  'crypto',
  'airline',
  'logistics',
  'telecom',
  'cloud',
  'sportswear',
  'car maker',
  'insurance',
  'cola',
  'tea',
  'payments',
  'software',
  'alcohol-free beer',
  'search',
  'supercars',
  'sports drink',
  'coffee',
] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * How the logo is built, after the archetypes real paddock sponsors use:
 *   mark   a solid geometric emblem (or roundel, monogram, animal) left of a clean wordmark
 *   speed  bold italic wordmark with speed bars in front
 *   block  condensed capitals on a colour field with a pictogram band
 *   wide   extended, widely spaced capitals with a thin rule
 *   word   the wordmark alone, big, with a rule under it
 */
export type LogoLayout = 'mark' | 'speed' | 'block' | 'wide' | 'word';

export interface Sponsor {
  /** lower-case ASCII, stable: other code refers to sponsors by id */
  readonly id: string;
  /** the wordmark, capitals (Azerbaijani letters and a hyphen allowed), 3 to 9 characters */
  readonly name: string;
  /** the descriptor under or after the name: ENERGY, BANK, AIRLINES... */
  readonly descriptor: string;
  readonly category: Category;
  readonly layout: LogoLayout;
  /** the archetype in words, for the sheet */
  readonly archetype: string;
  /** the idea behind the brand in a few words (no real brand behind it) */
  readonly nod: string;
  /** slanted wordmark (speed is always italic) */
  readonly italic?: boolean;
  /** wordmark letters alternate between ink and mark */
  readonly alternate?: boolean;
  readonly tagline: string;
  /** background */
  readonly field: Rgb;
  /** wordmark */
  readonly ink: Rgb;
  /** emblem, rules, bars and descriptor */
  readonly mark: Rgb;
}

export const SPONSORS: readonly Sponsor[] = [
  {
    id: 'qigilcim',
    name: 'QIĞILCIM',
    descriptor: 'ENERGY',
    category: 'energy drink',
    layout: 'mark',
    archetype: 'emblem + bold wordmark',
    nod: 'a spark (qığılcım) on a purple can',
    tagline: 'A spark in every can.',
    field: 0x2b0f4c,
    ink: 0xffe14d,
    mark: 0x4ff0d0,
  },
  {
    id: 'covgun',
    name: 'ÇOVĞUN',
    descriptor: 'ENERGY',
    category: 'extreme energy',
    layout: 'mark',
    archetype: 'italic wordmark + snow crystal',
    nod: 'a blizzard (çovğun) in a cold teal can',
    italic: true,
    tagline: 'Cold storm, hot laps.',
    field: 0x0c4a5a,
    ink: 0xeafcff,
    mark: 0xff6b4a,
  },
  {
    id: 'mesel',
    name: 'MƏŞƏL',
    descriptor: 'FUEL',
    category: 'fuel',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a torch (məşəl) for a fuel brand',
    tagline: 'Keeps the fire going.',
    field: 0x5c1a33,
    ink: 0xffe2b0,
    mark: 0x36c5b4,
  },
  {
    id: 'surtku',
    name: 'SÜRTKÜ',
    descriptor: 'MOTOR OIL',
    category: 'motor oil',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a cog with an oil drop: less friction',
    tagline: 'Less friction, more Baku.',
    field: 0xf1e7cf,
    ink: 0x3b2a1e,
    mark: 0x1b8a7a,
  },
  {
    id: 'izli',
    name: 'İZLİ',
    descriptor: 'TYRES',
    category: 'tyres',
    layout: 'word',
    archetype: 'condensed wordmark + rule',
    nod: 'tread marks (iz) on the asphalt',
    tagline: 'Leaves a mark.',
    field: 0x26303b,
    ink: 0xf4f1ea,
    mark: 0x5fd3a0,
  },
  {
    id: 'vaxtex',
    name: 'VAXTEX',
    descriptor: 'GENEVA BAKU',
    category: 'watches',
    layout: 'wide',
    archetype: 'wide caps + thin rule',
    nod: 'a plum and pearl watch house',
    tagline: 'Baku time, to the second.',
    field: 0x22143d,
    ink: 0xeae4f2,
    mark: 0xb79bd9,
  },
  {
    id: 'qenaet',
    name: 'QƏNAƏT',
    descriptor: 'BANK',
    category: 'bank',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a dowry chest: thrift (qənaət)',
    tagline: 'Saving since the caravans.',
    field: 0x0f5257,
    ink: 0xffffff,
    mark: 0xf4c95d,
  },
  {
    id: 'kismis',
    name: 'KİŞMİŞ',
    descriptor: 'COIN',
    category: 'crypto',
    layout: 'mark',
    archetype: 'coin monogram + wordmark',
    nod: 'a raisin-brown coin',
    tagline: 'Small, sweet, on-chain.',
    field: 0x4a2c12,
    ink: 0xfff4e0,
    mark: 0xe0a43a,
  },
  {
    id: 'leylek',
    name: 'LƏYLƏK',
    descriptor: 'AIRLINES',
    category: 'airline',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a stork (ləylək) in flight',
    tagline: 'Fly the Caspian way.',
    field: 0xeaf2f8,
    ink: 0x14406b,
    mark: 0xe98a4e,
  },
  {
    id: 'ulaq',
    name: 'ULAQ',
    descriptor: 'EXPRESS',
    category: 'logistics',
    layout: 'speed',
    archetype: 'italic wordmark + speed bars',
    nod: 'the relay courier (ulaq) of the old post roads',
    tagline: 'Galloping since the Silk Road.',
    field: 0x14213d,
    ink: 0xffffff,
    mark: 0xfca311,
  },
  {
    id: 'korpu',
    name: 'KÖRPÜ',
    descriptor: 'MOBILE',
    category: 'telecom',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a bridge (körpü) between people',
    tagline: 'Every signal, every street.',
    field: 0x1d3557,
    ink: 0xffffff,
    mark: 0x7bdff2,
  },
  {
    id: 'ciskin',
    name: 'ÇİSKİN',
    descriptor: 'CLOUD',
    category: 'cloud',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a fine drizzle (çiskin) from low cloud',
    tagline: 'Your data, softly kept.',
    field: 0xdfe7ee,
    ink: 0x34495e,
    mark: 0x8e7cc3,
  },
  {
    id: 'ceyran',
    name: 'CEYRAN',
    descriptor: 'SPORT',
    category: 'sportswear',
    layout: 'mark',
    archetype: 'animal mark + wordmark',
    nod: 'the goitered gazelle (ceyran) of Şirvan',
    tagline: 'Run like the steppe.',
    field: 0xf7f3e8,
    ink: 0x1a1a1a,
    mark: 0xd9622b,
  },
  {
    id: 'togrul',
    name: 'TOĞRUL',
    descriptor: 'MOTORSPORT',
    category: 'car maker',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'a falcon (toğrul) with spread wings',
    tagline: 'Built to soar.',
    field: 0x1b263b,
    ink: 0xf0ece2,
    mark: 0xd4a373,
  },
  {
    id: 'arxayin',
    name: 'ARXAYIN',
    descriptor: 'INSURANCE',
    category: 'insurance',
    layout: 'block',
    archetype: 'condensed caps on colour block',
    nod: 'an umbrella: peace of mind (arxayın)',
    tagline: "Arxayın ol. We've got you.",
    field: 0x2a9d8f,
    ink: 0xffffff,
    mark: 0x264653,
  },
  {
    id: 'zogal',
    name: 'ZOĞALLI',
    descriptor: 'ORIGINAL',
    category: 'cola',
    layout: 'word',
    archetype: 'bold wordmark + rule',
    nod: 'a cornelian-cherry (zoğal) soda',
    tagline: 'Sour, sweet, ice cold.',
    field: 0x8e1b3a,
    ink: 0xfff1f3,
    mark: 0xf7b2c4,
  },
  {
    id: 'armudu',
    name: 'ARMUDU',
    descriptor: 'TEA',
    category: 'tea',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the pear-shaped (armudu) tea glass',
    tagline: 'Brewed for Lənkəran mornings.',
    field: 0x1f4d3a,
    ink: 0xfff3d6,
    mark: 0xe8b04a,
  },
  {
    id: 'qepik',
    name: 'QƏPİK',
    descriptor: 'PAYMENTS',
    category: 'payments',
    layout: 'mark',
    archetype: 'coin mark + wordmark',
    nod: 'an old holed qəpik coin',
    tagline: 'Pay with small change.',
    field: 0xe9f5db,
    ink: 0x31572c,
    mark: 0x6f9a3b,
  },
  {
    id: 'xettat',
    name: 'XƏTTAT',
    descriptor: 'SOFT',
    category: 'software',
    layout: 'mark',
    archetype: 'emblem + light wordmark',
    nod: 'a calligrapher (xəttat) and his pen nib',
    tagline: 'Code in beautiful script.',
    field: 0xf8f4ec,
    ink: 0x1c1c1c,
    mark: 0xa4161a,
  },
  {
    id: 'arpali',
    name: 'ARPALI',
    descriptor: '0.0',
    category: 'alcohol-free beer',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'an ear of barley (arpa)',
    tagline: 'All barley, no buzz.',
    field: 0xf2c14e,
    ink: 0x3d2b1f,
    mark: 0x7f4f24,
  },
  {
    id: 'tapdim',
    name: 'TAPDIM',
    descriptor: 'SEARCH',
    category: 'search',
    layout: 'word',
    archetype: 'bold wordmark + rule',
    nod: '"I found it" (tapdım)',
    tagline: 'Found it. Tapdım!',
    field: 0x3a0ca3,
    ink: 0xffffff,
    mark: 0xf72585,
  },
  {
    id: 'qizmar',
    name: 'QIZMAR',
    descriptor: 'RACING',
    category: 'supercars',
    layout: 'mark',
    archetype: 'italic wordmark + emblem',
    nod: 'heat haze (qızmar: scorching)',
    italic: true,
    tagline: 'Hot from the first lap.',
    field: 0x003049,
    ink: 0xfcbf49,
    mark: 0xe0523a,
  },
  {
    id: 'cesme',
    name: 'ÇEŞMƏ',
    descriptor: 'THIRST AID',
    category: 'sports drink',
    layout: 'mark',
    archetype: 'italic wordmark + emblem',
    nod: 'a village spring (çeşmə)',
    italic: true,
    tagline: 'Fresh as a mountain spring.',
    field: 0xcaf0f8,
    ink: 0x03045e,
    mark: 0x0077b6,
  },
  {
    id: 'kozleme',
    name: 'KÖZLƏMƏ',
    descriptor: 'CAFFE',
    category: 'coffee',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'coffee roasted on embers (közləmə)',
    tagline: 'Roasted on the embers.',
    field: 0xede0d4,
    ink: 0x582f0e,
    mark: 0x9c6644,
  },
];

export function sponsorById(id: string): Sponsor | undefined {
  return SPONSORS.find((s) => s.id === id);
}
