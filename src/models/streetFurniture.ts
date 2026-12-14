import { shade, type Rgb } from '@/core/color';
import { hashf, mulberry32 } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import { GLYPH_HEIGHT, textWidth, writeText } from './pixelFont';

/**
 * Things that stand beside a street circuit. Convention for everything with a front: the front looks towards
 * +y. Model x runs along the long side. Every model is centred on the model centre unless noted.
 */

const STEEL: Rgb = 0x8e949c;
const STEEL_DARK: Rgb = 0x5c6068;
const POLE: Rgb = 0x3b3f47;
const BLACK: Rgb = 0x1b1b20;
const WHITE: Rgb = 0xf2f0e6;
const LAMP_GLASS: Rgb = 0xfff1c2;

// ---------------------------------------------------------------- street lamp

export const LAMP_HEIGHT_M = 10;

/** Tall street lamp of the avenue: a tapered pole with two arms along model x, a lantern on each. */
export function buildStreetLamp(): Vox {
  const H = vx(LAMP_HEIGHT_M);
  const arm = vx(1.75);
  const S = 2 * (arm + 4);
  const v = new Vox(S, 6, H + 2);
  const c = S / 2;
  v.box(c - 2, 1, 0, c + 2, 5, 3, POLE);
  v.box(c - 1, 2, 0, c + 1, 4, H, (_x, _y, z) => (z > 8 && z < 11 ? STEEL_DARK : POLE));
  for (const dir of [-1, 1]) {
    // the arm rises a little towards the lantern
    for (let d = 1; d <= arm; d++) {
      const z = H - 4 + Math.round((d / arm) * 3);
      v.box(c + dir * d - (dir < 0 ? 0 : 1), 2, z, c + dir * d + (dir < 0 ? 1 : 0), 4, z + 1, POLE);
    }
    const x0 = dir < 0 ? c - arm - 4 : c + arm - 2;
    v.box(x0, 1, H - 1, x0 + 6, 5, H, LAMP_GLASS, VoxKind.Emissive);
    v.box(x0, 1, H, x0 + 6, 5, H + 1, STEEL);
    v.box(x0 + 1, 2, H + 1, x0 + 5, 4, H + 2, STEEL_DARK);
  }
  v.box(c - 1, 2, H, c + 1, 4, H + 2, POLE);
  return v;
}

// ---------------------------------------------------------------- brake distance boards

export type BrakeDistance = 50 | 100 | 150;
export const BRAKE_BOARD_WIDTH_M = 1.625;
export const BRAKE_BOARD_HEIGHT_M = 2.5;

/**
 * Brake marker: a white board with the distance to the corner in metres, on two posts so it shows above the
 * wall. The digits are on both faces and read correctly from either side.
 */
export function buildBrakeBoard(distance: BrakeDistance): Vox {
  const W = vx(BRAKE_BOARD_WIDTH_M);
  const top = vx(BRAKE_BOARD_HEIGHT_M);
  const bottom = top - GLYPH_HEIGHT - 4;
  const v = new Vox(W, 2, top);
  for (const x of [1, W - 2]) v.box(x, 0, 0, x + 1, 2, bottom, STEEL);
  v.box(
    0,
    0,
    bottom,
    W,
    2,
    top,
    (x, _y, z) => (x === 0 || x === W - 1 || z === bottom || z === top - 1 ? BLACK : WHITE),
    VoxKind.Flat,
  );
  const text = String(distance);
  const pad = Math.floor((W - textWidth(text)) / 2);
  writeText(v, text, BLACK, { x: pad, y: 1, zTop: top - 3 });
  writeText(v, text, BLACK, { x: W - 1 - pad, y: 0, zTop: top - 3, mirrored: true });
  return v;
}

// ---------------------------------------------------------------- marshal post

export type MarshalSignal = 'off' | 'green' | 'yellow' | 'red' | 'blue';

const SIGNAL_COLOUR: Readonly<Record<MarshalSignal, Rgb>> = {
  off: 0x2c2f36,
  green: 0x35e06a,
  yellow: 0xffd21f,
  red: 0xff2e24,
  blue: 0x3d8bff,
};
const MARSHAL_ORANGE: Rgb = 0xf07a1c;

export const MARSHAL_POST_WIDTH_M = 1.75;
export const MARSHAL_POST_DEPTH_M = 2;
export const MARSHAL_POST_HEIGHT_M = 4;

/**
 * Marshal post: a steel platform at wall height with a railing, a marshal in orange, and a light panel on a
 * mast. The panel looks towards +y (place it facing the oncoming cars).
 */
export function buildMarshalPost(signal: MarshalSignal = 'off'): Vox {
  const W = vx(MARSHAL_POST_WIDTH_M);
  const D = vx(MARSHAL_POST_DEPTH_M);
  const H = vx(MARSHAL_POST_HEIGHT_M);
  const deck = vx(1);
  const v = new Vox(W, D, H);
  for (const x of [0, W - 1])
    for (const y of [0, D - 1]) v.box(x, y, 0, x + 1, y + 1, deck + 9, STEEL_DARK);
  v.box(0, 0, deck - 1, W, D, deck, (x, y) => ((x + y) % 4 === 0 ? STEEL_DARK : STEEL));
  // skirt with the post number, then mid and top rails
  v.box(0, 0, deck - 5, W, 1, deck - 1, WHITE, VoxKind.Flat);
  v.box(0, D - 1, deck - 5, W, D, deck - 1, WHITE, VoxKind.Flat);
  writeText(v, '7', BLACK, { x: 2, y: D - 1, zTop: deck - 1 });
  for (const z of [deck + 4, deck + 8]) {
    v.box(0, 0, z, W, 1, z + 1, MARSHAL_ORANGE, VoxKind.Flat);
    v.box(0, D - 1, z, W, D, z + 1, MARSHAL_ORANGE, VoxKind.Flat);
    v.box(0, 0, z, 1, D, z + 1, MARSHAL_ORANGE, VoxKind.Flat);
    v.box(W - 1, 0, z, W, D, z + 1, MARSHAL_ORANGE, VoxKind.Flat);
  }
  marshal(v, 4, 5, deck);
  // mast and light panel
  const mx = W - 4;
  v.box(mx, D - 3, deck, mx + 1, D - 2, H - 8, POLE);
  v.box(mx - 4, D - 3, H - 9, mx + 5, D - 1, H, BLACK);
  v.box(
    mx - 3,
    D - 2,
    H - 8,
    mx + 4,
    D - 1,
    H - 1,
    (x, _y, z) => (signal === 'off' && (x + z) % 2 === 0 ? 0x3a3e47 : SIGNAL_COLOUR[signal]),
    signal === 'off' ? VoxKind.Flat : VoxKind.Emissive,
  );
  return v;
}

/** A standing figure in orange overalls with a white helmet, feet at (x, y, z). */
function marshal(v: Vox, x: number, y: number, z: number): void {
  v.box(x, y, z, x + 3, y + 2, z + 6, 0xd96a14);
  v.box(x, y, z + 6, x + 3, y + 2, z + 11, MARSHAL_ORANGE);
  v.box(x - 1, y, z + 7, x + 4, y + 2, z + 10, MARSHAL_ORANGE);
  v.box(x, y, z + 11, x + 3, y + 2, z + 12, 0xd9a47c);
  v.box(x, y, z + 12, x + 3, y + 2, z + 14, WHITE);
}

// ---------------------------------------------------------------- start gantry

export const GANTRY_HEIGHT_M = 6.5;
export const GANTRY_DEPTH_M = 1;
export const START_LIGHT_PODS = 5;
const LIGHT_ON: Rgb = 0xff2a1c;
const LIGHT_OFF: Rgb = 0x4a1614;

export interface StartGantryOptions {
  /** clear span between the legs, metres */
  spanM?: number;
  /** how many of the five pods are lit, counted from the left as the grid sees them */
  lit?: number;
}

/**
 * Start gantry across the track: two lattice legs, a truss beam, and under its middle five light pods, each
 * with two red lights. The beam runs along model x; the lights look towards +y (towards the grid).
 */
export function buildStartGantry(opts: StartGantryOptions = {}): Vox {
  const span = vx(opts.spanM ?? 18);
  const lit = opts.lit ?? START_LIGHT_PODS;
  const leg = 5;
  const L = span + 2 * leg;
  const D = vx(GANTRY_DEPTH_M);
  const H = vx(GANTRY_HEIGHT_M);
  const beam = H - 7;
  const v = new Vox(L, D, H);
  for (const x0 of [0, L - leg]) latticeLeg(v, x0, leg, D, beam);
  // truss: two chords and zig-zag bracing, with a chequered band on the front
  v.box(0, 0, beam, L, D, beam + 1, STEEL);
  v.box(0, 0, H - 1, L, D, H, STEEL);
  for (let x = 0; x < L; x++) {
    const k = x % 12;
    const z = beam + 1 + (k < 6 ? k : 11 - k);
    if (z < H - 1) v.set(x, 0, z, STEEL_DARK).set(x, D - 1, z, STEEL_DARK);
    if (x % 12 === 0) v.box(x, 0, beam, x + 1, D, H, STEEL_DARK);
  }
  v.box(
    leg,
    D - 1,
    beam + 1,
    L - leg,
    D,
    H - 1,
    (x, _y, z) => (((x >> 1) + (z >> 1)) % 2 === 0 ? BLACK : WHITE),
    VoxKind.Flat,
  );
  lightPods(v, L / 2, D, beam, lit);
  return v;
}

/** A square lattice column: four corner tubes with rings and diagonals. */
function latticeLeg(v: Vox, x0: number, size: number, depth: number, height: number): void {
  for (const x of [x0, x0 + size - 1])
    for (const y of [0, depth - 1]) v.box(x, y, 0, x + 1, y + 1, height, STEEL);
  for (let z = 0; z < height; z++) {
    const k = z % 8;
    if (k === 0) v.box(x0, 0, z, x0 + size, depth, z + 1, STEEL_DARK);
    const d = Math.min(size - 1, k < size ? k : 7 - k);
    if (d >= 0) v.set(x0 + d, 0, z, STEEL_DARK).set(x0 + d, depth - 1, z, STEEL_DARK);
  }
  v.box(x0 - 0, 0, 0, x0 + size, depth, 2, 0x9a9a94);
}

/** Five pods hung under the beam. Each is a black housing with two lights on the front. */
function lightPods(v: Vox, cx: number, depth: number, beam: number, lit: number): void {
  const pitch = 9;
  const z0 = beam - 12;
  v.box(cx - 22, depth - 4, beam - 2, cx + 22, depth - 2, beam, BLACK);
  for (let i = 0; i < START_LIGHT_PODS; i++) {
    const x0 = Math.round(cx + (i - (START_LIGHT_PODS - 1) / 2) * pitch) - 3;
    v.box(x0, depth - 5, z0, x0 + 6, depth - 1, beam - 2, BLACK);
    const on = i < lit;
    for (const z of [z0 + 1, z0 + 6])
      v.box(
        x0 + 1,
        depth - 2,
        z,
        x0 + 5,
        depth - 1,
        z + 4,
        on ? LIGHT_ON : LIGHT_OFF,
        on ? VoxKind.Emissive : VoxKind.Flat,
      );
  }
}

// ---------------------------------------------------------------- advertising board

export const AD_BOARD_LENGTH_M = 6;
export const AD_BOARD_HEIGHT_M = 1.125;

export interface AdBrand {
  readonly text: string;
  readonly ink: Rgb;
  readonly field: Rgb;
  readonly stripe: Rgb;
}

/** Invented sponsors. None of these is a real company. */
export const AD_BRANDS: readonly AdBrand[] = [
  { text: 'ALOVNET', ink: 0xfff3d6, field: 0xd9541e, stripe: 0xf6c42d },
  { text: 'QARTAL', ink: 0xf2f0e6, field: 0x1f4f9a, stripe: 0x6fb2e8 },
  { text: 'ZƏFƏR', ink: 0x1b1b20, field: 0xf2c230, stripe: 0x1b1b20 },
];

/**
 * Track-side advertising board, 6 m long, printed on the front (+y) and bare on the back. The name is
 * repeated so that boards tile end to end.
 */
export function buildAdBoard(brand: AdBrand): Vox {
  const L = vx(AD_BOARD_LENGTH_M);
  const H = vx(AD_BOARD_HEIGHT_M);
  const v = new Vox(L, 3, H);
  v.box(
    0,
    2,
    1,
    L,
    3,
    H,
    (_x, _y, z) => (z === 1 || z === H - 1 ? brand.stripe : brand.field),
    VoxKind.Flat,
  );
  v.box(
    0,
    1,
    1,
    L,
    2,
    H,
    (x, _y, z) => (x % 8 === 0 || z === H - 1 ? STEEL_DARK : 0xc9c9c4),
    VoxKind.Flat,
  );
  for (let x = 4; x < L; x += 16) v.box(x, 0, 0, x + 1, 3, 1, STEEL_DARK);
  const half = L / 2;
  const w = textWidth(brand.text);
  for (const x0 of [0, half])
    writeText(v, brand.text, brand.ink, { x: x0 + Math.floor((half - w) / 2), y: 2, zTop: H - 3 });
  return v;
}

// ---------------------------------------------------------------- grandstand

export const GRANDSTAND_LENGTH_M = 20;
export const GRANDSTAND_DEPTH_M = 10;
export const GRANDSTAND_ROWS = 12;

const SEAT: Rgb = 0x2a5ea8;
const DECK: Rgb = 0xa9abb0;
const STEP: Rgb = 0xd8d4c8;
const SHIRTS: readonly Rgb[] = [
  0xd8342b, 0xf2f0e6, 0x2456c9, 0xf2c230, 0x2f9b4f, 0x23262e, 0xe8762c, 0x12a5c8, 0x8a8f98,
  0xf2f0e6,
];
const SKIN: readonly Rgb[] = [0xe0b08a, 0xc98f66, 0xf0c8a0, 0x9a6a48];
const HAIR: readonly Rgb[] = [0x2a2018, 0x4a3524, 0x1b1b20, 0xd8342b, 0xf2f0e6];

/**
 * A 20 m section of temporary grandstand: twelve rows on a steel scaffold, stair aisles, and a crowd. The
 * low front edge is on the +y side (towards the track). Sections tile end to end along x. With `roof` a
 * cantilever canopy covers the upper rows.
 */
export function buildGrandstand(opts: { roof?: boolean; seed?: number } = {}): Vox {
  const L = vx(GRANDSTAND_LENGTH_M);
  const D = vx(GRANDSTAND_DEPTH_M);
  const tread = 6;
  const riser = 3;
  const first = vx(1.25);
  const topDeck = first + (GRANDSTAND_ROWS - 1) * riser;
  const back = topDeck + vx(1.25);
  const roof = opts.roof ?? false;
  const v = new Vox(L, D, roof ? back + vx(3.5) : back + 1);
  const rnd = mulberry32(opts.seed ?? 77);
  const rowY = (r: number): number => D - 8 - (r + 1) * tread;
  const isAisle = (x: number): boolean => x % 80 >= 37 && x % 80 < 43;

  scaffold(v, L, D, back);
  for (let r = 0; r < GRANDSTAND_ROWS; r++) {
    const y0 = rowY(r);
    const z = first + r * riser;
    v.box(0, y0, z - 1, L, y0 + tread, z, (x) => (isAisle(x) ? STEP : DECK));
    v.box(0, y0 + tread - 1, z - riser, L, y0 + tread, z - 1, (x) =>
      isAisle(x) ? STEP : STEEL_DARK,
    );
    for (let x = 1; x + 3 < L; x += 4) {
      if (isAisle(x) || isAisle(x + 2)) continue;
      v.box(x, y0 + 1, z, x + 3, y0 + 4, z + 1, SEAT);
      v.box(x, y0 + 1, z + 1, x + 3, y0 + 2, z + 3, SEAT);
      if (rnd() < 0.86) spectator(v, x, y0 + 2, z + 1, rnd);
    }
  }
  // front fascia and rail, back wall, end rails
  v.box(
    0,
    D - 8,
    first - 6,
    L,
    D - 7,
    first + 4,
    (_x, _y, z) => (z >= first ? STEEL : z % 3 === 0 ? 0x2456c9 : WHITE),
    VoxKind.Flat,
  );
  v.box(
    0,
    0,
    topDeck - 2,
    L,
    1,
    back,
    (x, _y, z) => (z === back - 1 || x % 16 === 0 ? STEEL_DARK : 0x3d5f8f),
    VoxKind.Flat,
  );
  if (roof) canopy(v, L, back);
  return v;
}

/** Scaffold under the seats: standards on a grid with ledgers and braces, open enough to see through. */
function scaffold(v: Vox, L: number, D: number, back: number): void {
  const heightAt = (y: number): number =>
    Math.max(6, Math.round(back - 10 - ((back - 20) * y) / (D - 8)));
  for (let y = 0; y <= D - 8; y += 12)
    for (let x = 0; x < L; x += 16) {
      const top = heightAt(y);
      v.box(x, y, 0, x + 1, y + 1, top, STEEL);
      // diagonal brace on the back and on the ends
      if (y === 0 || x === 0)
        for (let k = 0; k < Math.min(top, 15); k++)
          v.set(
            x + (y === 0 ? k : 0),
            y + (y === 0 ? 0 : (k * 11) / 15),
            k * (top / 16),
            STEEL_DARK,
          );
    }
  for (let x = 0; x < L; x++)
    for (const z of [8, 24]) if (z < back - 12) v.set(x, 0, z, STEEL_DARK);
}

/** A seated spectator: shirt, head, hair or cap. Some wave a little flag. */
function spectator(v: Vox, x: number, y: number, z: number, rnd: () => number): void {
  const shirt = SHIRTS[Math.floor(rnd() * SHIRTS.length)] ?? WHITE;
  const skin = SKIN[Math.floor(rnd() * SKIN.length)] ?? 0xe0b08a;
  const hair = HAIR[Math.floor(rnd() * HAIR.length)] ?? BLACK;
  v.box(x, y, z, x + 3, y + 2, z + 3, shirt);
  v.box(x + 1, y, z + 3, x + 2, y + 2, z + 4, skin);
  v.box(x + 1, y, z + 4, x + 2, y + 2, z + 5, hair);
  if (rnd() < 0.06) {
    const flag = [0x12a5c8, 0xd8342b, 0x2f9b4f][Math.floor(rnd() * 3)] ?? WHITE;
    v.box(x + 2, y + 1, z + 3, x + 3, y + 2, z + 8, WHITE, VoxKind.Flat);
    v.box(x, y + 1, z + 6, x + 2, y + 2, z + 8, flag, VoxKind.Flat);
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
  v.box(0, reach - 1, top - 1, L, reach, top, 0x2456c9, VoxKind.Flat);
}
