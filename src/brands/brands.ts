import type { Rgb } from '@/core/color';

/**
 * Invented sponsors for banners, gantries, big screens, cars and team kit, in the spirit of GTA's parody
 * brands: each one nods to a famous paddock sponsor type with an Azerbaijani pun or sound-alike, a palette
 * from the same family and the same kind of logo, but its own name, emblem and composition. None copies a
 * trademark, its spelling (always 3 or more letters away) or its distinctive mark. Every name was checked
 * with a web search against real companies.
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
  /** the kind of real sponsor it parodies, described without its name */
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
    id: 'qocaq',
    name: 'QOÇAQ',
    descriptor: 'ENERGY',
    category: 'energy drink',
    layout: 'mark',
    archetype: 'emblem + bold wordmark',
    nod: 'the blue-silver bull can',
    tagline: 'Gives you horns.',
    field: 0x1b2c6b,
    ink: 0xdfe4ea,
    mark: 0xe3173e,
  },
  {
    id: 'div',
    name: 'DİV',
    descriptor: 'ENERGY',
    category: 'extreme energy',
    layout: 'mark',
    archetype: 'italic wordmark + creature mark',
    nod: 'the black-and-green claw can',
    italic: true,
    tagline: 'Unleash the div.',
    field: 0x0b0b0b,
    ink: 0x95d600,
    mark: 0xffffff,
  },
  {
    id: 'ilbiz',
    name: 'İLBİZ',
    descriptor: 'FUEL',
    category: 'fuel',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the yellow-red seashell fuel major',
    tagline: 'Comes out of its shell.',
    field: 0xffd100,
    ink: 0xd7261e,
    mark: 0x8c1a12,
  },
  {
    id: 'yagli',
    name: 'YAĞLI',
    descriptor: 'MOTOR OIL',
    category: 'motor oil',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the blue oil with the red one',
    tagline: 'Smooth as plov.',
    field: 0xf4f6f8,
    ink: 0x0b3d91,
    mark: 0xe2231a,
  },
  {
    id: 'pirallahi',
    name: 'PİRALLAHI',
    descriptor: 'TYRES',
    category: 'tyres',
    layout: 'word',
    archetype: 'condensed wordmark + rule',
    nod: 'the yellow-on-black Italian tyre maker',
    tagline: 'Power is nothing without çay.',
    field: 0x111111,
    ink: 0xffd100,
    mark: 0xe30613,
  },
  {
    id: 'vaxtex',
    name: 'VAXTEX',
    descriptor: 'GENEVA BAKU',
    category: 'watches',
    layout: 'wide',
    archetype: 'wide caps + thin rule',
    nod: 'the green-and-gold Swiss watch',
    tagline: 'Perpetually on Baku time.',
    field: 0x00563f,
    ink: 0xd8b65e,
    mark: 0xa8c8b4,
  },
  {
    id: 'sandiq',
    name: 'SANDIQ',
    descriptor: 'BANK',
    category: 'bank',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the red Spanish bank',
    tagline: "Safe as grandma's chest.",
    field: 0xec0000,
    ink: 0xffffff,
    mark: 0x5c0000,
  },
  {
    id: 'kismis',
    name: 'KİŞMİŞ',
    descriptor: 'COIN',
    category: 'crypto',
    layout: 'mark',
    archetype: 'coin monogram + wordmark',
    nod: 'the navy crypto exchange',
    tagline: 'To the moon, via the bazaar.',
    field: 0x0b2a5b,
    ink: 0xffffff,
    mark: 0xd6a84a,
  },
  {
    id: 'emir',
    name: 'ƏMİR',
    descriptor: 'AIRLINES',
    category: 'airline',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the red-and-gold Gulf airline',
    tagline: 'Salam, tomorrow.',
    field: 0xffffff,
    ink: 0xd71921,
    mark: 0xb08d57,
  },
  {
    id: 'dehliz',
    name: 'DƏHLİZ',
    descriptor: 'EXPRESS',
    category: 'logistics',
    layout: 'speed',
    archetype: 'italic wordmark + speed bars',
    nod: 'the yellow-red express courier',
    tagline: 'From door to dəhliz.',
    field: 0xc8102e,
    ink: 0xffcc00,
    mark: 0xffffff,
  },
  {
    id: 'alofon',
    name: 'ALOFON',
    descriptor: 'MOBILE',
    category: 'telecom',
    layout: 'mark',
    archetype: 'speech mark + wordmark',
    nod: 'the red mobile network',
    tagline: 'Alo? Alo? Alo!',
    field: 0xe60000,
    ink: 0xffffff,
    mark: 0xffc9c9,
  },
  {
    id: 'falci',
    name: 'FALÇI',
    descriptor: 'CLOUD',
    category: 'cloud',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the red database giant',
    tagline: 'We already read your data.',
    field: 0xc74634,
    ink: 0xffffff,
    mark: 0x3b1c10,
  },
  {
    id: 'pisik',
    name: 'PİŞİK',
    descriptor: 'SPORT',
    category: 'sportswear',
    layout: 'mark',
    archetype: 'animal mark + wordmark',
    nod: 'the black-and-white big-cat sportswear',
    tagline: 'Always lands on its feet.',
    field: 0x101010,
    ink: 0xffffff,
    mark: 0x9aa0a6,
  },
  {
    id: 'mercimek',
    name: 'MƏRCİMƏK',
    descriptor: 'MOTORSPORT',
    category: 'car maker',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the silver arrows car maker',
    tagline: 'The best or mərcimək.',
    field: 0x15181c,
    ink: 0xd0d4d8,
    mark: 0x00c9b7,
  },
  {
    id: 'arxayin',
    name: 'ARXAYIN',
    descriptor: 'INSURANCE',
    category: 'insurance',
    layout: 'block',
    archetype: 'condensed caps on colour block',
    nod: 'the blue box insurer',
    tagline: "Arxayın ol. We've got you.",
    field: 0x00008f,
    ink: 0xffffff,
    mark: 0xff1721,
  },
  {
    id: 'kolaqala',
    name: 'KOLA-QALA',
    descriptor: 'ORIGINAL',
    category: 'cola',
    layout: 'word',
    archetype: 'italic wordmark + rule',
    nod: 'the red cola',
    italic: true,
    tagline: 'Open the gates.',
    field: 0xe41e2b,
    ink: 0xffffff,
    mark: 0x1a1a1a,
  },
  {
    id: 'cayton',
    name: 'ÇAYTON',
    descriptor: 'TEA',
    category: 'tea',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the yellow-label tea',
    tagline: 'Brewed for armudu glasses.',
    field: 0xffd200,
    ink: 0xc8191f,
    mark: 0x6e1a0e,
  },
  {
    id: 'pulpay',
    name: 'PULPAY',
    descriptor: 'PAYMENTS',
    category: 'payments',
    layout: 'mark',
    archetype: 'italic wordmark + coin mark',
    nod: 'the two-blue online wallet',
    italic: true,
    tagline: 'Pay with pul.',
    field: 0xf2f6fb,
    ink: 0x003087,
    mark: 0x0099dd,
  },
  {
    id: 'mikrob',
    name: 'MİKROB',
    descriptor: 'SOFT',
    category: 'software',
    layout: 'mark',
    archetype: 'emblem + light wordmark',
    nod: 'the grey software giant',
    tagline: 'Infecting every desk.',
    field: 0xf3f3f3,
    ink: 0x5e5e5e,
    mark: 0x6aa300,
  },
  {
    id: 'heykel',
    name: 'HEYKƏL',
    descriptor: '0.0',
    category: 'alcohol-free beer',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the green 0.0 beer',
    tagline: 'Stand still. Drive later.',
    field: 0x0d4d2a,
    ink: 0xffffff,
    mark: 0xe2001a,
  },
  {
    id: 'gozel',
    name: 'GÖZƏL',
    descriptor: 'SEARCH',
    category: 'search',
    layout: 'word',
    archetype: 'multicolour wordmark',
    nod: 'the many-coloured search engine',
    alternate: true,
    tagline: 'Just gözəl it.',
    field: 0xffffff,
    ink: 0x4285f4,
    mark: 0xea4335,
  },
  {
    id: 'makaron',
    name: 'MAKARON',
    descriptor: 'RACING',
    category: 'supercars',
    layout: 'mark',
    archetype: 'italic wordmark + emblem',
    nod: 'the papaya racing team',
    italic: true,
    tagline: 'Al dente on the apex.',
    field: 0xff8000,
    ink: 0x111111,
    mark: 0x1e4fb0,
  },
  {
    id: 'qatiqade',
    name: 'QATIQADE',
    descriptor: 'THIRST AID',
    category: 'sports drink',
    layout: 'mark',
    archetype: 'italic wordmark + emblem',
    nod: 'the orange-bolt sports drink',
    italic: true,
    tagline: "Is it in you? It's qatıq.",
    field: 0x161616,
    ink: 0xffffff,
    mark: 0xf47b20,
  },
  {
    id: 'levengi',
    name: 'LƏVƏNGİ',
    descriptor: 'CAFFE',
    category: 'coffee',
    layout: 'mark',
    archetype: 'emblem + wordmark',
    nod: 'the navy Italian coffee',
    tagline: 'Italian roast, Lənkəran soul.',
    field: 0xf8f6f2,
    ink: 0x1b2f6b,
    mark: 0xc8102e,
  },
];

export function sponsorById(id: string): Sponsor | undefined {
  return SPONSORS.find((s) => s.id === id);
}
