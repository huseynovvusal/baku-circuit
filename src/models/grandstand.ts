import { shade, type Rgb } from '@/core/color';
import { hashf, mulberry32, type Rng } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import { spectatorOutfit } from './people';
import { STEEL, STEEL_DARK } from './truss';

/**
 * Temporary grandstand on a steel scaffold: tiered rows, stair aisles, a back wall and a crowd. The low front
 * edge is on the +y side (towards the track). Modules tile end to end along x.
 */

export const GRANDSTAND_LENGTH_M = 20;
export const GRANDSTAND_DEPTH_M = 10;
export const CROWD_STAND_LENGTH_M = 8;
export const CROWD_STAND_DEPTH_M = 12;

export interface GrandstandOptions {
  /** module length: 8 m, or a multiple of 10 m */
  lengthM?: number;
  depthM?: number;
  /** a cantilever canopy over the upper rows */
  roof?: boolean;
  /** share of the seats that are taken, 0..1 */
  fill?: number;
  seed?: number;
}

const TREAD = 6;
const RISER = 3;
const FIRST_ROW = vx(1.25);
const AISLE = 6;

const SEAT: Rgb = 0x33363e;
const DECK: Rgb = 0xa9abb0;
const STEP: Rgb = 0xd8d4c8;
const WHITE: Rgb = 0xf2f0e6;
const FASCIA: Rgb = 0x2456c9;
const BACK_WALL: Rgb = 0x3d5f8f;

/** What the pieces of the stand need to know about its shape, voxels. */
interface Shape {
  readonly L: number;
  readonly D: number;
  readonly rows: number;
  /** depth of the walkway in front of the first row */
  readonly front: number;
  /** level of the top of the back wall */
  readonly back: number;
  /** stairs repeat with this pitch along x */
  readonly aislePitch: number;
}

function shapeOf(lengthM: number, depthM: number): Shape {
  const L = vx(lengthM);
  const D = vx(depthM);
  const rows = Math.floor((D - 8) / TREAD);
  const topDeck = FIRST_ROW + (rows - 1) * RISER;
  return {
    L,
    D,
    rows,
    front: D - rows * TREAD,
    back: topDeck + vx(1.25),
    aislePitch: L % 80 === 0 ? 80 : L,
  };
}

/** Height of a grandstand in metres, without building it. */
export function grandstandHeight(opts: GrandstandOptions = {}): number {
  const s = shapeOf(opts.lengthM ?? GRANDSTAND_LENGTH_M, opts.depthM ?? GRANDSTAND_DEPTH_M);
  return (opts.roof ? s.back + vx(3.5) - 1 : s.back) / vx(1);
}

export function buildGrandstand(opts: GrandstandOptions = {}): Vox {
  const s = shapeOf(opts.lengthM ?? GRANDSTAND_LENGTH_M, opts.depthM ?? GRANDSTAND_DEPTH_M);
  const { L, D } = s;
  const roof = opts.roof ?? false;
  const fill = opts.fill ?? 0.86;
  const v = new Vox(L, D, roof ? s.back + vx(3.5) : s.back + 1);
  const rnd = mulberry32(opts.seed ?? 77);
  const isAisle = (x: number): boolean => {
    const m = (x % s.aislePitch) - (s.aislePitch - AISLE) / 2;
    return m >= 0 && m < AISLE;
  };

  scaffold(v, s);
  for (let r = 0; r < s.rows; r++) {
    const y0 = D - s.front - (r + 1) * TREAD;
    const z = FIRST_ROW + r * RISER;
    v.box(0, y0, z - 1, L, y0 + TREAD, z, (x) => (isAisle(x) ? STEP : DECK));
    v.box(0, y0 + TREAD - 1, z - RISER, L, y0 + TREAD, z - 1, (x) =>
      isAisle(x) ? shade(STEP, 0.8) : STEEL_DARK,
    );
    for (let x = 1; x + 3 < L; x += 4) {
      if (isAisle(x) || isAisle(x + 2)) continue;
      v.box(x, y0 + 1, z, x + 3, y0 + 4, z + 1, SEAT);
      v.box(x, y0 + 1, z + 1, x + 3, y0 + 2, z + 3, SEAT);
      if (rnd() < fill) spectator(v, x, y0 + 2, z + 1, rnd);
    }
  }
  // front fascia and rail, back wall
  const yFront = D - s.front;
  v.box(
    0,
    yFront,
    FIRST_ROW - 6,
    L,
    yFront + 1,
    FIRST_ROW + 4,
    (_x, _y, z) => (z >= FIRST_ROW ? STEEL : z % 3 === 0 ? FASCIA : WHITE),
    VoxKind.Flat,
  );
  v.box(
    0,
    0,
    s.back - vx(1.25) - 2,
    L,
    2,
    s.back,
    (x, _y, z) => (z === s.back - 1 || x % 16 === 0 ? STEEL_DARK : BACK_WALL),
    VoxKind.Flat,
  );
  if (roof) canopy(v, L, s.back);
  return v;
}

/** Scaffold under the seats: standards on a grid with ledgers and braces, open enough to see through. */
function scaffold(v: Vox, s: Shape): void {
  const run = s.D - s.front;
  const heightAt = (y: number): number =>
    Math.max(6, Math.round(s.back - 10 - ((s.back - 20) * y) / run));
  for (let y = 0; y <= run; y += 12)
    for (let x = 0; x < s.L; x += 16) {
      const top = heightAt(y);
      v.box(x, y, 0, x + 1, y + 1, top, STEEL);
      // diagonal brace on the back and on the ends
      if (y !== 0 && x !== 0) continue;
      for (let k = 0; k < Math.min(top, 15); k++)
        v.set(x + (y === 0 ? k : 0), y + (y === 0 ? 0 : (k * 11) / 15), k * (top / 16), STEEL_DARK);
    }
  for (let x = 0; x < s.L; x++)
    for (const z of [8, 24]) if (z < s.back - 12) v.set(x, 0, z, STEEL_DARK);
}

/**
 * A seated spectator: shoulders in the shirt colour, then a head one voxel wide with a gap to the next
 * person, so a full stand reads as rows of people and not as a carpet. Hair, a cap with its peak to the
 * front or a wide sun hat. Some hold up a flag.
 */
function spectator(v: Vox, x: number, y: number, z: number, rnd: Rng): void {
  const o = spectatorOutfit(rnd);
  v.box(x, y, z, x + 3, y + 2, z + 2, o.top);
  if (o.shortSleeves) v.box(x, y + 1, z, x + 3, y + 2, z + 1, o.skin);
  v.box(x + 1, y, z + 2, x + 2, y + 2, z + 3, o.skin);
  if (o.wear === 'hat') v.box(x, y, z + 3, x + 3, y + 2, z + 4, o.head);
  else if (o.wear === 'cap') v.box(x + 1, y, z + 3, x + 2, y + 3, z + 4, o.head);
  else {
    v.box(x + 1, y, z + 3, x + 2, y + 2, z + 4, o.head);
    v.set(x + 1, y, z + 2, o.head);
  }
  if (rnd() < 0.07) {
    v.box(x + 2, y + 1, z + 2, x + 3, y + 2, z + 8, WHITE, VoxKind.Flat);
    v.box(x - 1, y + 1, z + 7, x + 2, y + 2, z + 8, 0x00b5e2, VoxKind.Flat);
    v.box(x - 1, y + 1, z + 6, x + 2, y + 2, z + 7, 0xef3340, VoxKind.Flat);
    v.box(x - 1, y + 1, z + 5, x + 2, y + 2, z + 6, 0x509e2f, VoxKind.Flat);
  }
}

/** Canopy over the upper rows, carried by the rear columns. */
function canopy(v: Vox, L: number, back: number): void {
  const top = v.sz - 2;
  const reach = vx(4.5);
  for (let x = 0; x < L; x += 32) {
    v.box(x, 0, back, x + 2, 2, top, STEEL);
    for (let y = 0; y < reach; y++) v.set(x, y, top - 1 - Math.floor(y / 6), STEEL_DARK);
  }
  v.box(L - 2, 0, back, L, 2, top, STEEL);
  v.box(0, 0, top, L, reach, top + 1, (x, y) =>
    shade(0xe9e6dc, x % 32 === 0 || y === reach - 1 ? 0.8 : 0.96 + 0.06 * hashf(x >> 3, y >> 3, 2)),
  );
  v.box(0, reach - 1, top - 1, L, reach, top, FASCIA, VoxKind.Flat);
}
