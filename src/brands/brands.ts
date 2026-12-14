import type { Rgb } from '@/core/color';

/**
 * Invented sponsors for banners, gantries, big screens, cars and team kit. Serious, believable brands with
 * Azerbaijani roots (wind, rock, wave, steel, spring, bridge...). Every name was checked with a web search
 * against real companies and trademarks, and no logo copies a real mark's shape or colour scheme.
 */

export const CATEGORIES = [
  'energy drink',
  'fuel',
  'tyres',
  'telecom',
  'bank',
  'airline',
  'watches',
  'logistics',
  'cloud',
  'lubricant',
  'car maker',
  'sportswear',
  'insurance',
  'luxury',
  'tourism',
  'construction',
  'mineral water',
  'fintech',
  'soft drink',
  'tea',
  'wind power',
  'audio',
  'shipping',
  'cybersecurity',
] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * How the logo is built, after the archetypes real paddock sponsors use:
 *   mark   a solid geometric emblem (or roundel, shield, monogram, chevron) left of a clean wordmark
 *   speed  bold italic wordmark with speed bars in front
 *   flag   bold italic wordmark behind a slanted colour flag
 *   block  condensed capitals on a colour field with a pictogram band
 *   wide   extended, widely spaced capitals with a thin rule
 */
export type LogoLayout = 'mark' | 'speed' | 'flag' | 'block' | 'wide';

export interface Sponsor {
  /** lower-case ASCII, stable: other code refers to sponsors by id */
  readonly id: string;
  /** the wordmark, capitals, 4 to 7 letters */
  readonly name: string;
  /** the descriptor under or after the name: ENERGY, BANK, AIR... */
  readonly descriptor: string;
  readonly category: Category;
  readonly layout: LogoLayout;
  /** the archetype in words, for the sheet */
  readonly archetype: string;
  /** slanted wordmark (layouts 'mark'; speed and flag are always italic) */
  readonly italic?: boolean;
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
    id: 'tufan',
    name: 'TUFAN',
    descriptor: 'ENERGY',
    category: 'energy drink',
    layout: 'speed',
    archetype: 'italic wordmark + speed bars',
    tagline: 'Unleash the storm.',
    field: 0x2a0f4a,
    ink: 0xffffff,
    mark: 0xc6ff3d,
  },
  {
    id: 'yanar',
    name: 'YANAR',
    descriptor: 'FUEL',
    category: 'fuel',
    layout: 'flag',
    archetype: 'italic wordmark + slant flag',
    tagline: 'Fuel for the long run.',
    field: 0xf4f2ed,
    ink: 0x16181d,
    mark: 0xe0401c,
  },
  {
    id: 'qaya',
    name: 'QAYA',
    descriptor: 'TYRES',
    category: 'tyres',
    layout: 'block',
    archetype: 'condensed block + tread band',
    tagline: 'Grip like rock.',
    field: 0x22262b,
    ink: 0xf4f4f0,
    mark: 0xff7a1a,
  },
  {
    id: 'dalga',
    name: 'DALGA',
    descriptor: 'TELECOM',
    category: 'telecom',
    layout: 'mark',
    archetype: 'emblem tile + wordmark',
    tagline: 'Connected at every corner.',
    field: 0x0a2342,
    ink: 0xffffff,
    mark: 0x22c7f0,
  },
  {
    id: 'sutun',
    name: 'SUTUN',
    descriptor: 'BANK',
    category: 'bank',
    layout: 'mark',
    archetype: 'emblem tile (columns) + wordmark',
    tagline: 'Banking on solid ground.',
    field: 0xf3efe6,
    ink: 0x1b1e24,
    mark: 0x0f5a44,
  },
  {
    id: 'durna',
    name: 'DURNA',
    descriptor: 'AIR',
    category: 'airline',
    layout: 'mark',
    archetype: 'roundel + wordmark',
    tagline: 'Fly the Caspian.',
    field: 0xf7f5ef,
    ink: 0x1e2a3a,
    mark: 0x0e8a91,
  },
  {
    id: 'saniye',
    name: 'SANIYE',
    descriptor: 'WATCHES',
    category: 'watches',
    layout: 'wide',
    archetype: 'wide caps + thin rule',
    tagline: 'Every second counts.',
    field: 0x0f1114,
    ink: 0xece6d6,
    mark: 0xc5a258,
  },
  {
    id: 'korpu',
    name: 'KORPU',
    descriptor: 'LOGISTICS',
    category: 'logistics',
    layout: 'block',
    archetype: 'condensed block + arrow band',
    tagline: 'Bridging continents.',
    field: 0x15406b,
    ink: 0xffffff,
    mark: 0x45d39b,
  },
  {
    id: 'samavi',
    name: 'SAMAVI',
    descriptor: 'CLOUD',
    category: 'cloud',
    layout: 'mark',
    archetype: 'chevron mark + italic',
    italic: true,
    tagline: 'Computing, sky high.',
    field: 0x0e1020,
    ink: 0xffffff,
    mark: 0x7b61ff,
  },
  {
    id: 'surax',
    name: 'SURAX',
    descriptor: 'LUBRICANTS',
    category: 'lubricant',
    layout: 'mark',
    archetype: 'shield + wordmark',
    tagline: 'Engineered to flow.',
    field: 0x8c1d18,
    ink: 0xfff2d9,
    mark: 0xf5b81e,
  },
  {
    id: 'samur',
    name: 'SAMUR',
    descriptor: 'MOTORS',
    category: 'car maker',
    layout: 'mark',
    archetype: 'roundel monogram + wordmark',
    tagline: 'Built to endure.',
    field: 0xe4e6ea,
    ink: 0x111418,
    mark: 0x8a6a3c,
  },
  {
    id: 'cevik',
    name: 'CEVIK',
    descriptor: 'SPORT',
    category: 'sportswear',
    layout: 'mark',
    archetype: 'chevron + italic wordmark',
    italic: true,
    tagline: 'Move faster.',
    field: 0xff5a36,
    ink: 0xffffff,
    mark: 0x1a1a1a,
  },
  {
    id: 'qalxan',
    name: 'QALXAN',
    descriptor: 'INSURANCE',
    category: 'insurance',
    layout: 'mark',
    archetype: 'arch emblem + wordmark',
    tagline: 'Shelter that holds.',
    field: 0x1f3a93,
    ink: 0xffffff,
    mark: 0x8fd3ff,
  },
  {
    id: 'shebeke',
    name: 'SHEBEKE',
    descriptor: 'JEWELLERY',
    category: 'luxury',
    layout: 'wide',
    archetype: 'wide caps + lozenge rule',
    tagline: 'Light through lattice.',
    field: 0x3b0d2c,
    ink: 0xf3e2c4,
    mark: 0xd8a7b1,
  },
  {
    id: 'manzara',
    name: 'MANZARA',
    descriptor: 'TRAVEL',
    category: 'tourism',
    layout: 'mark',
    archetype: 'sunrise emblem + wordmark',
    tagline: 'Wake up to the view.',
    field: 0x0a8f93,
    ink: 0xffffff,
    mark: 0xffb238,
  },
  {
    id: 'polad',
    name: 'POLAD',
    descriptor: 'CONSTRUCTION',
    category: 'construction',
    layout: 'block',
    archetype: 'condensed block + beam band',
    tagline: 'Built in steel.',
    field: 0x37474f,
    ink: 0xffffff,
    mark: 0xffc400,
  },
  {
    id: 'bulaq',
    name: 'BULAQ',
    descriptor: 'WATER',
    category: 'mineral water',
    layout: 'mark',
    archetype: 'drop emblem + wordmark',
    tagline: 'From the mountain spring.',
    field: 0xe6f3fb,
    ink: 0x0b3561,
    mark: 0x1e88e5,
  },
  {
    id: 'qepik',
    name: 'QEPIK',
    descriptor: 'PAY',
    category: 'fintech',
    layout: 'mark',
    archetype: 'monogram roundel + wordmark',
    tagline: 'Every coin, instantly.',
    field: 0x0c0c10,
    ink: 0xffffff,
    mark: 0x00d48a,
  },
  {
    id: 'zogal',
    name: 'ZOGAL',
    descriptor: 'SODA',
    category: 'soft drink',
    layout: 'mark',
    archetype: 'pictorial emblem + italic',
    italic: true,
    tagline: 'Sour cherry, sparkling.',
    field: 0xfff3e8,
    ink: 0x4a0d1f,
    mark: 0xc8102e,
  },
  {
    id: 'armudu',
    name: 'ARMUDU',
    descriptor: 'TEA',
    category: 'tea',
    layout: 'mark',
    archetype: 'roundel + wordmark',
    tagline: 'Brewed the Baku way.',
    field: 0x6b1d12,
    ink: 0xfff1dc,
    mark: 0xe0a84f,
  },
  {
    id: 'kulek',
    name: 'KULEK',
    descriptor: 'WIND POWER',
    category: 'wind power',
    layout: 'mark',
    archetype: 'rotor mark + wordmark',
    tagline: 'Powered by the Caspian wind.',
    field: 0xf1f8f4,
    ink: 0x0f3d2e,
    mark: 0x2bb673,
  },
  {
    id: 'aheng',
    name: 'AHENG',
    descriptor: 'AUDIO',
    category: 'audio',
    layout: 'mark',
    archetype: 'equaliser mark + wordmark',
    tagline: 'Sound in harmony.',
    field: 0x2b2f3a,
    ink: 0xffffff,
    mark: 0xff4d6d,
  },
  {
    id: 'liman',
    name: 'LIMAN',
    descriptor: 'LINES',
    category: 'shipping',
    layout: 'mark',
    archetype: 'house flag + wordmark',
    tagline: 'Caspian to the world.',
    field: 0x0b2545,
    ink: 0xffffff,
    mark: 0xe63946,
  },
  {
    id: 'kilid',
    name: 'KILID',
    descriptor: 'SECURITY',
    category: 'cybersecurity',
    layout: 'mark',
    archetype: 'hexagon emblem + wordmark',
    tagline: 'Locked, by design.',
    field: 0x312e81,
    ink: 0xffffff,
    mark: 0xa5b4fc,
  },
];

export function sponsorById(id: string): Sponsor | undefined {
  return SPONSORS.find((s) => s.id === id);
}
