import type { Rgb } from '@/core/color';
import { chance, type BuildingPlan, type StyleId } from './BuildingPlan';

/** How the openings of the upper storeys look. */
export type WindowKind = 'arch' | 'rect' | 'small' | 'ribbon' | 'curtain' | 'none';
/** How the ground floor looks. */
export type GroundKind = 'doors' | 'arcade' | 'shop' | 'curtain' | 'posts' | 'plain';

/** Everything the facade painter needs. Sizes are units of 1/8 m. */
export interface FacadeSpec {
  readonly wall: Rgb;
  /** frames, cornices, pilasters */
  readonly trim: Rgb;
  /** plinth and shadow lines */
  readonly dark: Rgb;
  readonly glass: readonly Rgb[];
  /** doors, balconies, awnings */
  readonly accent: Rgb;
  readonly storeyPx: number;
  readonly bayPx: number;
  readonly cornicePx: number;
  readonly minGroundPx: number;
  readonly windows: WindowKind;
  readonly ground: GroundKind;
  /** slab balconies under some windows */
  readonly balconies?: boolean;
  /** glazed wooden balconies, the Old City kind */
  readonly woodBalconies?: boolean;
  readonly pilasters?: boolean;
  /** stone courses on the ground floor */
  readonly courses?: boolean;
  /** a creeper may grow up some of the walls */
  readonly ivy?: boolean;
  /** battlements along the top */
  readonly crenels?: boolean;
  /** woven ornament bands instead of windows (the Carpet Museum) */
  readonly carpet?: boolean;
  /** share of bays that get a window, 0..1 */
  readonly fill: number;
}

export type RoofPattern = 'gravel' | 'metal' | 'slab' | 'carpet';
export type RoofDetails = 'none' | 'stairs' | 'plant' | 'skylights' | 'chimneys';

export interface RoofSpec {
  /** three tones, dark to light */
  readonly field: readonly [Rgb, Rgb, Rgb];
  readonly parapet: Rgb;
  /** width of the parapet, pixels; 0 for none */
  readonly parapetPx: number;
  readonly pattern: RoofPattern;
  readonly details: RoofDetails;
}

export interface Skin {
  readonly facade: FacadeSpec;
  readonly roof: RoofSpec;
}

function pick<T>(list: readonly T[], seed: number, channel: number): T {
  const item = list[Math.floor(chance(seed, channel) * list.length)];
  if (item === undefined) throw new Error('empty palette');
  return item;
}

const GLASS_DARK: readonly Rgb[] = [0x3f4d60, 0x4d5d72, 0x35414f, 0x5f6f82];
const GLASS_OLD: readonly Rgb[] = [0x3c434c, 0x474d55, 0x33393f];

const OLD_WALLS: readonly Rgb[] = [0xd9c79e, 0xcfbb8e, 0xe0d0aa, 0xc8b48a, 0xd4c094];
const MANSION_WALLS: readonly Rgb[] = [0xe6d6ae, 0xead9b6, 0xdcc99c, 0xe9dcc0, 0xd9c8a8, 0xe3cfa0];
const CIVIC_WALLS: readonly Rgb[] = [0xe2d3aa, 0xd8c89e, 0xe8dcbc, 0xdccfae];
const SOVIET_WALLS: readonly Rgb[] = [0xcfc9ba, 0xd8d0b8, 0xc4c2b8, 0xd9cdb0, 0xbfc4c4, 0xd2c6b2];
const SOVIET_BALCONY: readonly Rgb[] = [0x9fb4b8, 0xc9b98f, 0xa8b89a, 0xb9a9a0];
const TOWER_GLASS: readonly Rgb[] = [0x5b8fb0, 0x4f84a0, 0x6aa0b8, 0x4a8088, 0x6d7f93, 0x7f8f9c];
const MALL_WALLS: readonly Rgb[] = [0xdcd8ce, 0xd0ccc4, 0xe2dccc];
const MALL_STRIPE: readonly Rgb[] = [0xb8452e, 0x2f6f8a, 0xc79a2e, 0x4f8a5a];
const WOOD: readonly Rgb[] = [0x7a5236, 0x6b4a30, 0x5f7a5a, 0x4f6f8a, 0x8a5a3c];

const ROOF_PALE: RoofSpec['field'] = [0xab9f8a, 0xb9ad96, 0xc2b69e];
const ROOF_RED: RoofSpec['field'] = [0x8f5a48, 0x9c6652, 0xa8725c];
const ROOF_GREY: RoofSpec['field'] = [0x85888e, 0x8f9296, 0x999ca0];
const ROOF_TAR: RoofSpec['field'] = [0x73767c, 0x7c7f86, 0x868990];
const ROOF_LIGHT: RoofSpec['field'] = [0x8f979f, 0x9aa2aa, 0xa4acb4];
const ROOF_METAL: RoofSpec['field'] = [0xa4aeb6, 0xb6c0c8, 0xc4ccd2];

function lighten(c: Rgb, t: number): Rgb {
  const ch = (s: number): number => {
    const v = (c >> s) & 255;
    return Math.round(v + (255 - v) * t);
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function darken(c: Rgb, f: number): Rgb {
  const ch = (s: number): number => Math.round(((c >> s) & 255) * f);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function oldRoof(seed: number): RoofSpec['field'] {
  const r = chance(seed, 21);
  return r < 0.6 ? ROOF_PALE : r < 0.85 ? ROOF_RED : ROOF_GREY;
}

const BUILDERS: Readonly<Record<StyleId, (seed: number) => Skin>> = {
  oldCity: (seed) => {
    const wall = pick(OLD_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.3),
        dark: darken(wall, 0.66),
        glass: GLASS_OLD,
        accent: pick(WOOD, seed, 12),
        storeyPx: 24,
        bayPx: 20 + Math.floor(chance(seed, 13) * 3) * 2,
        cornicePx: 3,
        minGroundPx: 20,
        windows: 'small',
        ground: 'doors',
        woodBalconies: chance(seed, 14) < 0.55,
        courses: true,
        ivy: chance(seed, 17) < 0.3,
        fill: 0.62,
      },
      roof: {
        field: oldRoof(seed),
        parapet: lighten(wall, 0.12),
        parapetPx: 3,
        pattern: 'gravel',
        details: 'chimneys',
      },
    };
  },
  mansion: (seed) => {
    const wall = pick(MANSION_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.42),
        dark: darken(wall, 0.7),
        glass: GLASS_DARK,
        accent: pick(WOOD, seed, 12),
        storeyPx: 24,
        bayPx: 22 + Math.floor(chance(seed, 13) * 3) * 2,
        cornicePx: 5,
        minGroundPx: 22,
        windows: 'arch',
        ground: chance(seed, 15) < 0.4 ? 'shop' : 'doors',
        balconies: chance(seed, 14) < 0.65,
        pilasters: chance(seed, 16) < 0.5,
        courses: true,
        ivy: chance(seed, 17) < 0.45,
        fill: 1,
      },
      roof: {
        field: oldRoof(seed),
        parapet: lighten(wall, 0.2),
        parapetPx: 3,
        pattern: chance(seed, 22) < 0.3 ? 'metal' : 'gravel',
        details: 'chimneys',
      },
    };
  },
  civic: (seed) => {
    const wall = pick(CIVIC_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.45),
        dark: darken(wall, 0.68),
        glass: GLASS_DARK,
        accent: 0x5a3f2a,
        storeyPx: 26,
        bayPx: 26,
        cornicePx: 6,
        minGroundPx: 26,
        windows: 'arch',
        ground: 'arcade',
        pilasters: true,
        courses: true,
        fill: 1,
      },
      roof: {
        field: chance(seed, 21) < 0.5 ? ROOF_GREY : ROOF_PALE,
        parapet: lighten(wall, 0.2),
        parapetPx: 4,
        pattern: 'metal',
        details: 'skylights',
      },
    };
  },
  soviet: (seed) => {
    const wall = pick(SOVIET_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.3),
        dark: darken(wall, 0.7),
        glass: GLASS_DARK,
        accent: pick(SOVIET_BALCONY, seed, 12),
        storeyPx: 24,
        bayPx: 24 + Math.floor(chance(seed, 13) * 2) * 4,
        cornicePx: 3,
        minGroundPx: 22,
        windows: 'rect',
        ground: chance(seed, 15) < 0.3 ? 'shop' : 'doors',
        balconies: chance(seed, 14) < 0.75,
        fill: 1,
      },
      roof: {
        field: ROOF_TAR,
        parapet: lighten(wall, 0.1),
        parapetPx: 3,
        pattern: 'gravel',
        details: 'stairs',
      },
    };
  },
  glass: (seed) => {
    const wall = pick(TOWER_GLASS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.5),
        dark: darken(wall, 0.62),
        glass: [darken(wall, 0.82), wall, lighten(wall, 0.22), lighten(wall, 0.4)],
        accent: 0xe8eef2,
        storeyPx: 28,
        bayPx: 12 + Math.floor(chance(seed, 13) * 3) * 4,
        cornicePx: 4,
        minGroundPx: 32,
        windows: 'curtain',
        ground: 'curtain',
        fill: 1,
      },
      roof: {
        field: ROOF_LIGHT,
        parapet: lighten(wall, 0.55),
        parapetPx: 3,
        pattern: 'slab',
        details: 'plant',
      },
    };
  },
  mall: (seed) => {
    const wall = pick(MALL_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.4),
        dark: darken(wall, 0.7),
        glass: [0x4f7c98, 0x5a88a4, 0x6c98b0],
        accent: pick(MALL_STRIPE, seed, 12),
        storeyPx: 32,
        bayPx: 32,
        cornicePx: 4,
        minGroundPx: 30,
        windows: 'ribbon',
        ground: 'shop',
        fill: 0.5,
      },
      roof: {
        field: ROOF_LIGHT,
        parapet: lighten(wall, 0.3),
        parapetPx: 4,
        pattern: 'slab',
        details: 'skylights',
      },
    };
  },
  shed: (seed) => {
    const wall = chance(seed, 11) < 0.5 ? 0xc2c6ca : 0xd6d2c8;
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.4),
        dark: darken(wall, 0.6),
        glass: GLASS_DARK,
        accent: 0x6a7078,
        storeyPx: 24,
        bayPx: 40,
        cornicePx: 3,
        minGroundPx: 16,
        windows: 'none',
        ground: 'posts',
        fill: 0,
      },
      roof: {
        field: ROOF_METAL,
        parapet: 0xd8dde2,
        parapetPx: 2,
        pattern: 'metal',
        details: 'none',
      },
    };
  },
  mosque: (seed) => {
    const wall = pick(OLD_WALLS, seed, 11);
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.35),
        dark: darken(wall, 0.66),
        glass: GLASS_OLD,
        accent: 0x3f6f7a,
        storeyPx: 30,
        bayPx: 28,
        cornicePx: 4,
        minGroundPx: 26,
        windows: 'arch',
        ground: 'arcade',
        courses: true,
        fill: 1,
      },
      roof: {
        field: ROOF_PALE,
        parapet: lighten(wall, 0.15),
        parapetPx: 3,
        pattern: 'gravel',
        details: 'none',
      },
    };
  },
  rampart: () => {
    const wall = 0xcdb98c;
    return {
      facade: {
        wall,
        trim: lighten(wall, 0.22),
        dark: darken(wall, 0.6),
        glass: GLASS_OLD,
        accent: wall,
        storeyPx: 24,
        bayPx: 24,
        cornicePx: 7,
        minGroundPx: 100000,
        windows: 'none',
        ground: 'plain',
        courses: true,
        crenels: true,
        fill: 0,
      },
      roof: {
        field: [darken(wall, 0.8), darken(wall, 0.88), darken(wall, 0.94)],
        parapet: lighten(wall, 0.18),
        parapetPx: 3,
        pattern: 'gravel',
        details: 'none',
      },
    };
  },
};

/** The look of an ordinary building of the given plan. */
export function skinFor(plan: BuildingPlan): Skin {
  const skin = BUILDERS[plan.style](plan.seed);
  switch (plan.landmark) {
    case 'governmentHouse':
      return {
        facade: {
          ...skin.facade,
          wall: 0xe4d2a4,
          trim: 0xf6ebcc,
          dark: 0x9c8658,
          storeyPx: 26,
          bayPx: 24,
          cornicePx: 8,
          minGroundPx: 44,
        },
        roof: { ...skin.roof, field: ROOF_PALE, parapetPx: 5, details: 'skylights' },
      };
    case 'philharmonic':
      return {
        facade: {
          ...skin.facade,
          wall: 0xecd690,
          trim: 0xfaf4e2,
          dark: 0xa8935a,
          bayPx: 28,
          storeyPx: 44,
          minGroundPx: 44,
        },
        roof: { ...skin.roof, field: ROOF_GREY, details: 'none' },
      };
    case 'carpetMuseum':
      return {
        facade: {
          ...skin.facade,
          wall: 0xc9a24a,
          trim: 0xe9cf86,
          dark: 0x7a3a2a,
          accent: 0x8f2f2a,
          windows: 'none',
          ground: 'curtain',
          carpet: true,
          fill: 0,
        },
        roof: {
          field: [0xb58a3a, 0xc9a24a, 0xdcb964],
          parapet: 0x8f2f2a,
          parapetPx: 3,
          pattern: 'carpet',
          details: 'none',
        },
      };
    case 'flameTower':
      return {
        facade: {
          ...skin.facade,
          wall: 0x5f9cc4,
          trim: 0xbfe0f0,
          dark: 0x3a6a92,
          glass: [0x4f88b4, 0x5f9cc4, 0x7ab4d6, 0xe0975a],
          bayPx: 12,
        },
        roof: { ...skin.roof, details: 'none' },
      };
    default:
      return skin;
  }
}

/** Plain stone or metal with no openings: domes, turrets, minarets, roof plant. */
export function plainSkin(wall: Rgb, roofTone: Rgb = wall): Skin {
  return {
    facade: {
      wall,
      trim: lighten(wall, 0.3),
      dark: darken(wall, 0.7),
      glass: GLASS_OLD,
      accent: wall,
      storeyPx: 24,
      bayPx: 24,
      cornicePx: 0,
      minGroundPx: 0,
      windows: 'none',
      ground: 'plain',
      fill: 0,
    },
    roof: {
      field: [darken(roofTone, 0.94), roofTone, lighten(roofTone, 0.12)],
      parapet: lighten(roofTone, 0.2),
      parapetPx: 0,
      pattern: 'gravel',
      details: 'none',
    },
  };
}

export const DOME_TURQUOISE: Rgb = 0x4a9c9c;
export const DOME_STONE: Rgb = 0xd2c096;
export const DOME_GREY: Rgb = 0x8a9aa0;
export const PLANT_GREY: Rgb = 0xa8aeb4;
