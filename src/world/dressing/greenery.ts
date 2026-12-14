import { hashf } from '@/core/rng';
import { distanceToPolyline, PolygonIndex } from '../PolygonIndex';
import type { Building, Pt } from '../types';
import type { DressingContext } from './context';
import type { Rect } from './FreeSpace';
import type { DressingKind } from './types';
import { SIZE } from './types';

/** Street lamps stand this far apart along each side of the avenues, metres. */
export const LAMP_SPACING = 30;
/** Lamps stand this far beyond the edge of the asphalt: behind the barrier, on the pavement. */
const LAMP_BEYOND = 2.9;
const PARK_TREE_SPACING = 9;
const ROW_TREE_SPACING = 8;
/** Palms grow on the seafront boulevard only: this close to the shore, metres. */
export const PALM_BELT = 170;
/** Cypresses stand this close to the old walls and the monuments, metres. */
const HERITAGE_REACH = 30;
/** A park smaller than this is a small square, square metres. */
const SMALL_SQUARE = 2500;
/** Trunk footprint a tree keeps to itself, metres. */
const TRUNK = 1.2;

/** Street lamps on both sides of the lap, staggered, on the pavement behind the barrier. */
export function dressLamps(ctx: DressingContext): void {
  const { track } = ctx;
  for (const side of [1, -1] as const)
    for (let d = side > 0 ? 0 : LAMP_SPACING / 2; d < track.length; d += LAMP_SPACING)
      ctx.tryBeside(
        'lamp',
        d,
        side,
        LAMP_BEYOND,
        { length: 1.2, depth: SIZE.lamp.depth },
        'along',
        0,
        {
          roads: false,
        },
      );
}

/** Where a tree grows decides its species. */
type Setting = 'park' | 'square' | 'avenue' | 'single';

/**
 * The mapped trees, the mapped tree rows (one tree every 8 m) and trees scattered in the parks, each of a
 * species that grows in Baku and suits its place: pines and planes in the parks and along the avenues,
 * cypresses near the old walls and the monuments, olives in the small squares, palms only on the seafront
 * boulevard and only a few.
 */
export function dressTrees(ctx: DressingContext): void {
  const world = ctx.space.world;
  const heritage = heritageIndex(world.buildings);
  const plant = (x: number, y: number, setting: Setting, salt: number): void => {
    const kind = species(ctx, heritage, x, y, setting, salt);
    plantIfFree(ctx, kind, x, y);
  };
  world.trees.forEach((t, i) => {
    plant(t.p[0], t.p[1], ctx.space.inPark(t.p[0], t.p[1]) ? 'park' : 'single', i);
  });
  world.treeRows.forEach((row, r) => {
    alongRow(row, (x, y, k) => {
      plant(x, y, 'avenue', r * 131 + k);
    });
  });
  world.parks.forEach((park, i) => {
    const setting: Setting = area(park) < SMALL_SQUARE ? 'square' : 'park';
    scatter(ctx, park, i, (x, y, salt) => {
      plant(x, y, setting, salt);
    });
  });
}

function species(
  ctx: DressingContext,
  heritage: Heritage,
  x: number,
  y: number,
  setting: Setting,
  salt: number,
): DressingKind {
  const h = hashf(Math.round(x * 3) + salt, Math.round(y * 3), ctx.seed + 21);
  if (heritage.near(x, y)) return h < 0.75 ? 'cypress' : 'olive';
  const seafront = ctx.space.coastDistance(x, y) < PALM_BELT;
  if (seafront && setting !== 'avenue') {
    // the boulevard: pines, planes and olives, a few palms
    if (h < 0.14) return 'palm';
    if (h < 0.42) return 'pine';
    if (h < 0.7) return 'plane';
    if (h < 0.9) return 'olive';
    return 'bush';
  }
  switch (setting) {
    case 'square':
      return h < 0.6 ? 'olive' : h < 0.85 ? 'cypress' : 'bush';
    case 'avenue':
      return h < 0.8 ? 'plane' : 'pine';
    case 'park':
      return h < 0.45 ? 'plane' : h < 0.85 ? 'pine' : h < 0.92 ? 'cypress' : 'bush';
    case 'single':
      return h < 0.65 ? 'plane' : h < 0.9 ? 'pine' : 'olive';
  }
}

function plantIfFree(ctx: DressingContext, kind: DressingKind, x: number, y: number): void {
  const { space } = ctx;
  // trees keep clear of the barrier so their trunks never stand in the fence
  if (space.onVerge(x, y) || !space.freeAt(x, y, { roads: false })) return;
  const r: Rect = { x, y, angle: 0, length: TRUNK, depth: TRUNK };
  if (!space.claim(r, { roads: false })) return;
  const v = Math.floor(hashf(Math.round(x), Math.round(y), ctx.seed + 5) * 1000);
  ctx.add(kind, x, y, hashf(Math.round(x), Math.round(y), ctx.seed + 6) * Math.PI * 2, v);
}

function alongRow(row: readonly Pt[], each: (x: number, y: number, k: number) => void): void {
  let k = 0;
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i];
    const b = row[i + 1];
    if (!a || !b) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.round(len / ROW_TREE_SPACING));
    for (let j = 0; j < count; j++)
      each(a[0] + ((b[0] - a[0]) * j) / count, a[1] + ((b[1] - a[1]) * j) / count, k++);
  }
}

/** Trees on a jittered grid inside a park, with gaps. */
function scatter(
  ctx: DressingContext,
  park: readonly Pt[],
  parkIndex: number,
  each: (x: number, y: number, salt: number) => void,
): void {
  const inside = new PolygonIndex([park]);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of park) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  const s = PARK_TREE_SPACING;
  for (let gy = Math.floor(y0 / s); gy <= Math.floor(y1 / s); gy++)
    for (let gx = Math.floor(x0 / s); gx <= Math.floor(x1 / s); gx++) {
      if (hashf(gx, gy, ctx.seed + 11) > 0.62) continue;
      const x = (gx + 0.15 + 0.7 * hashf(gx, gy, ctx.seed + 12)) * s;
      const y = (gy + 0.15 + 0.7 * hashf(gx, gy, ctx.seed + 13)) * s;
      if (inside.contains(x, y)) each(x, y, gx * 31 + gy + parkIndex);
    }
}

/** The old city walls (map buildings thinner than a few metres), monuments, mosques and named old buildings. */
interface Heritage {
  near(x: number, y: number): boolean;
}

const HERITAGE_KINDS = new Set([
  'historic',
  'mosque',
  'synagogue',
  'church',
  'castle',
  'monument',
  'ruins',
]);
const HERITAGE_NAMES = /Qala|Qız|Şirvanşah|türbə|Məscid|Karvansaray|Hamam|Qapı/i;

function heritageIndex(buildings: readonly Building[]): Heritage {
  const lines: Pt[][] = [];
  for (const b of buildings) {
    const a = area(b.poly);
    const thin = a / Math.max(1, perimeter(b.poly)) < 1.6 && perimeter(b.poly) > 60;
    if (thin || HERITAGE_KINDS.has(b.kind) || (b.name !== null && HERITAGE_NAMES.test(b.name)))
      lines.push([...b.poly, ...b.poly.slice(0, 1)]);
  }
  // coarse grid of the lines' points, so a query only looks at the nearby ones
  const cell = 64;
  const grid = new Map<number, Pt[][]>();
  for (const line of lines) {
    const keys = new Set<number>();
    for (const [x, y] of line) keys.add(Math.floor(x / cell) * 4096 + Math.floor(y / cell));
    for (const k of keys) {
      const list = grid.get(k);
      if (list) list.push(line);
      else grid.set(k, [line]);
    }
  }
  // answers are kept per 4 m cell: parks ask for thousands of points
  const memo = new Map<number, boolean>();
  const test = (x: number, y: number): boolean => {
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = grid.get((cx + i) * 4096 + cy + j);
        if (list?.some((line) => distanceToPolyline(x, y, line) < HERITAGE_REACH)) return true;
      }
    return false;
  };
  return {
    near(x, y) {
      const mx = Math.floor(x / 4);
      const my = Math.floor(y / 4);
      const key = mx * 65536 + my;
      let v = memo.get(key);
      if (v === undefined) memo.set(key, (v = test((mx + 0.5) * 4, (my + 0.5) * 4)));
      return v;
    },
  };
}

function area(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a && b) s += b[0] * a[1] - a[0] * b[1];
  }
  return Math.abs(s) / 2;
}

function perimeter(poly: readonly Pt[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a && b) s += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  return s;
}
