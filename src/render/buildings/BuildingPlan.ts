import { hash3, strSeed } from '@/core/rng';
import type { Pt } from '@/world/types';

/** The looks a building can have. Chosen from the map data alone, so the city is the same on every run. */
export type StyleId =
  | 'oldCity' // Icherisheher houses: weathered limestone cubes, few small windows, wooden balconies
  | 'mansion' // oil-boom town houses: pale sandstone, arched windows, cornices
  | 'civic' // Stalin-era and public buildings: sandstone with pilasters and tall arches
  | 'soviet' // plastered and panel blocks with balconies
  | 'glass' // modern curtain-wall towers
  | 'mall' // big retail boxes
  | 'shed' // canopies, garages, pit buildings
  | 'mosque' // stone hall with a dome
  | 'rampart'; // the Old City wall: bare limestone with battlements

export type LandmarkId = 'governmentHouse' | 'philharmonic' | 'carpetMuseum' | 'flameTower';

/** What the renderer needs to know about a footprint to plan it. */
export interface BuildingFacts {
  readonly id: string | null;
  readonly name: string | null;
  /** OSM building tag */
  readonly kind: string;
  /** metres, or null when the map does not say */
  readonly h: number | null;
  /** footprint area, square metres */
  readonly area: number;
  /** length of the outline, metres (0 when not known) */
  readonly perimeter?: number;
  /** footprint centre, world metres */
  readonly cx: number;
  readonly cy: number;
}

export interface BuildingPlan {
  readonly style: StyleId;
  readonly landmark: LandmarkId | null;
  /** wall height, metres */
  readonly height: number;
  /** per-building random seed */
  readonly seed: number;
}

/** One storey in the map data (heights there are levels times this). */
export const STOREY_M = 3.2;

/** Rough outline of the walled Old City, world metres. */
const OLD_CITY: readonly Pt[] = [
  [-890, 140],
  [-830, 60],
  [-610, 0],
  [-520, 20],
  [-450, 180],
  [-410, 300],
  [-440, 400],
  [-560, 520],
  [-680, 660],
  [-770, 640],
  [-900, 540],
  [-930, 400],
  [-900, 250],
];

export function inOldCity(x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = OLD_CITY.length - 1; i < OLD_CITY.length; j = i++) {
    const a = OLD_CITY[i];
    const b = OLD_CITY[j];
    if (!a || !b) continue;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside;
  }
  return inside;
}

const LANDMARKS: readonly (readonly [RegExp, LandmarkId])[] = [
  [/^hökumət evi$/, 'governmentHouse'],
  [/filarmoniya/, 'philharmonic'],
  [/xalçası muzeyi/, 'carpetMuseum'],
];

/** Flame Towers are plain "Tower 1..3" in the map data; only they are that tall under that name. */
const FLAME_TOWER = /^tower [123]$/;

export function landmarkOf(f: BuildingFacts): LandmarkId | null {
  const name = (f.name ?? '').toLocaleLowerCase('az');
  if (name === '') return null;
  if (FLAME_TOWER.test(name) && (f.h ?? 0) > 120) return 'flameTower';
  for (const [pattern, id] of LANDMARKS) if (pattern.test(name)) return id;
  return null;
}

const LANDMARK_STYLE: Readonly<Record<LandmarkId, StyleId>> = {
  governmentHouse: 'civic',
  philharmonic: 'civic',
  carpetMuseum: 'mall',
  flameTower: 'glass',
};

const SHED_KINDS = new Set(['roof', 'carport', 'garages', 'garage']);
const RETAIL_KINDS = new Set(['retail', 'supermarket', 'electronic_shop']);
const CIVIC_KINDS = new Set([
  'government',
  'university',
  'college',
  'school',
  'hospital',
  'train_station',
]);
const WORK_KINDS = new Set(['office', 'commercial', 'hotel']);
const HOME_KINDS = new Set(['apartments', 'residential']);
const CIVIC_NAME =
  /teatr|sarayı|muzey|akademiya|universitet|məhkəmə|nazir|məclis|prezident|icra hakimiyyəti|prokuror|institut/;
const MALL_NAME = /mall|univermaq|ticarət mərkəzi|bulvar$/;

/** Seed of a building: from its map id, or from where it stands when it has none. */
export function seedOf(f: BuildingFacts): number {
  return f.id !== null ? strSeed(f.id) : hash3(Math.round(f.cx * 4), Math.round(f.cy * 4), 0x5eed);
}

/** A float in [0, 1) that depends on the seed and a channel number. */
export function chance(seed: number, channel: number): number {
  return hash3(seed, seed >>> 16, channel) / 4294967296;
}

/** Long and thin: a free-standing wall drawn on the map as a building (the fortress wall is). */
export function isWallLike(f: BuildingFacts): boolean {
  const perimeter = f.perimeter ?? 0;
  return perimeter > 100 && f.area / perimeter < 1.7;
}

export function chooseStyle(f: BuildingFacts, seed = seedOf(f)): StyleId {
  const landmark = landmarkOf(f);
  if (landmark) return LANDMARK_STYLE[landmark];
  const name = (f.name ?? '').toLocaleLowerCase('az');
  const h = f.h;
  if (f.kind === 'mosque' || f.kind === 'synagogue' || /məscid|mescid/.test(name)) return 'mosque';
  if (SHED_KINDS.has(f.kind) || f.area < 14) return 'shed';
  if (isWallLike(f)) return 'rampart';
  if (h !== null && h >= 34) {
    // tall slabs: some are late Soviet housing, the rest is new glass
    return HOME_KINDS.has(f.kind) && h < 60 && chance(seed, 1) < 0.55 ? 'soviet' : 'glass';
  }
  if (WORK_KINDS.has(f.kind) && h !== null && h >= 22) return 'glass';
  if (RETAIL_KINDS.has(f.kind) || (MALL_NAME.test(name) && f.area > 1500)) return 'mall';
  const old = inOldCity(f.cx, f.cy);
  if (old && (f.kind === 'historic' || f.area < 900) && (h === null || h <= 13)) return 'oldCity';
  if (CIVIC_KINDS.has(f.kind) || CIVIC_NAME.test(name)) return 'civic';
  if (old) return 'mansion';
  if (f.kind === 'house' || f.kind === 'detached') return 'mansion';
  if (HOME_KINDS.has(f.kind)) return h !== null && h <= 10 ? 'mansion' : 'soviet';
  if (h === null) {
    // no height and no useful tag: big footprints are blocks, small ones old town houses
    if (f.area > 2200) return chance(seed, 2) < 0.5 ? 'soviet' : 'civic';
    return chance(seed, 2) < (f.area > 700 ? 0.45 : 0.22) ? 'soviet' : 'mansion';
  }
  if (h <= 13.5) return chance(seed, 2) < 0.16 ? 'soviet' : 'mansion';
  if (h <= 20)
    return chance(seed, 2) < 0.5 ? 'soviet' : chance(seed, 3) < 0.5 ? 'civic' : 'mansion';
  return chance(seed, 2) < 0.75 ? 'soviet' : 'civic';
}

/** Storey counts a style may get when the map gives no height, with weights. */
const DEFAULT_STOREYS: Readonly<Record<StyleId, readonly (readonly [number, number])[]>> = {
  oldCity: [
    [1, 2],
    [2, 5],
    [3, 2],
  ],
  mansion: [
    [2, 2],
    [3, 4],
    [4, 3],
  ],
  civic: [
    [3, 2],
    [4, 4],
    [5, 3],
  ],
  soviet: [
    [4, 2],
    [5, 5],
    [9, 2],
  ],
  glass: [
    [10, 2],
    [14, 3],
    [18, 2],
  ],
  mall: [
    [2, 2],
    [3, 3],
    [4, 2],
  ],
  shed: [[1, 1]],
  mosque: [
    [2, 3],
    [3, 2],
  ],
  rampart: [[3, 1]],
};

/**
 * Height for a building the map gives none for: a storey count typical of the style, picked by the seed.
 * Very small footprints stay low whatever the style.
 */
export function defaultHeight(style: StyleId, area: number, seed: number): number {
  const options = DEFAULT_STOREYS[style];
  let total = 0;
  for (const [, weight] of options) total += weight;
  let pick = chance(seed, 7) * total;
  let storeys = options[0]?.[0] ?? 1;
  for (const [count, weight] of options) {
    storeys = count;
    pick -= weight;
    if (pick < 0) break;
  }
  if (area < 60) storeys = Math.min(storeys, 1);
  else if (area < 160) storeys = Math.min(storeys, 2);
  else if (area < 320) storeys = Math.min(storeys, 4);
  return storeys * STOREY_M;
}

export function planBuilding(f: BuildingFacts): BuildingPlan {
  const seed = seedOf(f);
  const landmark = landmarkOf(f);
  const style = chooseStyle(f, seed);
  let height = f.h !== null && f.h > 0 ? f.h : defaultHeight(style, f.area, seed);
  // the map lists the Philharmonic as two levels; its halls are about four ordinary storeys high
  if (landmark === 'philharmonic') height = Math.max(height, 4 * STOREY_M);
  return { style, landmark, height: Math.max(2.4, height), seed };
}

export interface StoreyLayout {
  /** storeys above the ground floor */
  readonly upper: number;
  /** height of the ground floor, pixels */
  readonly groundPx: number;
}

/**
 * Split a wall into a cornice, equal upper storeys and a ground floor that takes what is left, so the
 * ground floor is never lower than `minGroundPx` (it is usually the tallest storey, as in the real street).
 */
export function storeyLayout(
  wallPx: number,
  storeyPx: number,
  cornicePx: number,
  minGroundPx: number,
): StoreyLayout {
  const room = wallPx - cornicePx - minGroundPx;
  const upper = Math.max(0, Math.floor(room / storeyPx));
  return { upper, groundPx: Math.max(0, wallPx - cornicePx - upper * storeyPx) };
}
