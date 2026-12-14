import type { Rgb } from '@/core/color';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import { BRANDS, type Brand } from './brands';
import { MARSHAL_OUTFIT, standingFigure } from './people';
import { GLYPH_HEIGHT, textWidth, writeText } from './pixelFont';
import { latticeColumn, STEEL, STEEL_DARK, trussBeam } from './truss';

/**
 * Things that stand beside a street circuit. Convention for everything with a front: the front looks towards
 * +y. Model x runs along the long side. Every model is centred on the model centre unless noted.
 */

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
export const BRAKE_BOARD_WIDTH_M = 1.875;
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
  const rail = deck + 9;
  const v = new Vox(W, D, H);
  for (const x of [0, W - 2])
    for (const y of [0, D - 2]) v.box(x, y, 0, x + 2, y + 2, rail, STEEL_DARK);
  v.box(0, 0, deck - 1, W, D, deck, (x, y) => ((x + y) % 4 === 0 ? STEEL_DARK : STEEL));
  // skirt with the post number, front and back
  v.box(0, 0, deck - 6, W, 2, deck - 1, WHITE, VoxKind.Flat);
  v.box(0, D - 2, deck - 6, W, D, deck - 1, WHITE, VoxKind.Flat);
  for (const y of [D - 2, D - 1]) writeText(v, '7', BLACK, { x: 5, y, zTop: deck - 2 });
  // hand rail all round
  v.box(0, 0, rail - 1, W, D, rail, MARSHAL_ORANGE, VoxKind.Flat);
  v.cut(2, 2, rail - 1, W - 2, D - 2, rail);
  standingFigure(v, 6, 6, deck, MARSHAL_OUTFIT);
  // mast and light panel
  v.box(W - 4, D - 4, deck, W - 2, D - 2, H - 9, POLE);
  v.box(W - 9, D - 4, H - 9, W, D - 2, H, BLACK);
  v.box(
    W - 8,
    D - 2,
    H - 8,
    W - 1,
    D,
    H - 1,
    (x, _y, z) => (signal === 'off' && (x + z) % 2 === 0 ? 0x3a3e47 : SIGNAL_COLOUR[signal]),
    signal === 'off' ? VoxKind.Flat : VoxKind.Emissive,
  );
  return v;
}

// ---------------------------------------------------------------- start gantry

export const GANTRY_HEIGHT_M = 6.5;
export const GANTRY_DEPTH_M = 1;
/** clear width between the legs */
export const GANTRY_SPAN_M = 18;
export const START_LIGHT_PODS = 5;
const LIGHT_ON: Rgb = 0xff2a1c;
const LIGHT_OFF: Rgb = 0x4a1614;

export interface StartGantryOptions {
  /** clear span between the legs, metres */
  spanM?: number;
  /** how many of the five pods are lit, counted from the left as the grid sees them */
  lit?: number;
}

/** The frame both gantries share: two lattice legs and a truss beam across the track, along model x. */
interface GantryFrame {
  readonly v: Vox;
  readonly L: number;
  readonly D: number;
  readonly H: number;
  /** level of the lower chord of the beam */
  readonly beam: number;
  readonly leg: number;
}

function gantryFrame(spanM: number): GantryFrame {
  const leg = 5;
  const L = vx(spanM) + 2 * leg;
  const D = vx(GANTRY_DEPTH_M);
  const H = vx(GANTRY_HEIGHT_M);
  const beam = H - 7;
  const v = new Vox(L, D, H);
  for (const x0 of [0, L - leg]) latticeColumn(v, x0, 0, leg, D, beam);
  trussBeam(v, 0, L, 0, D, beam, H);
  return { v, L, D, H, beam, leg };
}

/**
 * Start gantry across the track: two lattice legs, a truss beam with a chequered band, and under its middle
 * five light pods, each with two red lights. The lights look towards +y (towards the grid).
 */
export function buildStartGantry(opts: StartGantryOptions = {}): Vox {
  const { v, L, D, H, beam, leg } = gantryFrame(opts.spanM ?? GANTRY_SPAN_M);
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
  lightPods(v, L / 2, D, beam, opts.lit ?? START_LIGHT_PODS);
  return v;
}

/**
 * Banner gantry across the track: the same frame with a printed banner on both faces of the beam. The name
 * reads correctly from either side.
 */
export function buildBannerGantry(brand: Brand, spanM: number = GANTRY_SPAN_M): Vox {
  const { v, L, D, H, beam, leg } = gantryFrame(spanM);
  const z0 = beam - 3;
  const paint = (_x: number, _y: number, z: number): Rgb =>
    z === z0 || z === H - 1 ? brand.stripe : brand.field;
  v.box(leg, 0, z0, L - leg, 2, H, paint, VoxKind.Flat);
  v.box(leg, D - 2, z0, L - leg, D, H, paint, VoxKind.Flat);
  const w = textWidth(brand.text);
  const copies = 3;
  const slot = (L - 2 * leg) / copies;
  for (let i = 0; i < copies; i++) {
    const x0 = Math.round(leg + i * slot + (slot - w) / 2);
    for (const y of [D - 2, D - 1]) writeText(v, brand.text, brand.ink, { x: x0, y, zTop: H - 4 });
    for (const y of [0, 1])
      writeText(v, brand.text, brand.ink, { x: x0 + w - 1, y, zTop: H - 4, mirrored: true });
  }
  return v;
}

/** Five pods hung under the beam. Each is a black housing with two lights on the front. */
function lightPods(v: Vox, cx: number, depth: number, beam: number, lit: number): void {
  const pitch = 9;
  const z0 = beam - 12;
  v.box(cx - 22, depth - 4, beam - 2, cx + 22, depth - 2, beam, BLACK);
  for (let i = 0; i < START_LIGHT_PODS; i++) {
    const x0 = Math.round(cx + (i - (START_LIGHT_PODS - 1) / 2) * pitch) - 3;
    v.box(x0, depth - 6, z0, x0 + 6, depth - 2, beam - 2, BLACK);
    const on = i < lit;
    for (const z of [z0 + 1, z0 + 6])
      v.box(
        x0 + 1,
        depth - 2,
        z,
        x0 + 5,
        depth,
        z + 4,
        on ? LIGHT_ON : LIGHT_OFF,
        on ? VoxKind.Emissive : VoxKind.Flat,
      );
  }
}

// ---------------------------------------------------------------- advertising board

export const AD_BOARD_LENGTH_M = 6;
export const AD_BOARD_HEIGHT_M = 1.125;

export type AdBrand = Brand;

export const AD_BRANDS: readonly AdBrand[] = [BRANDS.red, BRANDS.navy, BRANDS.yellow];

/**
 * Track-side advertising board, 6 m long, printed on the front (+y) and bare on the back. Boards tile end to
 * end. Front and back are two voxels thick each so neither shows through the other.
 */
export function buildAdBoard(brand: AdBrand): Vox {
  const L = vx(AD_BOARD_LENGTH_M);
  const H = vx(AD_BOARD_HEIGHT_M);
  const v = new Vox(L, 4, H);
  v.box(0, 0, 1, L, 2, H, (x, _y, z) => (x % 8 === 0 || z === H - 1 ? STEEL_DARK : 0xc9c9c4));
  v.box(
    0,
    2,
    1,
    L,
    4,
    H,
    (x, _y, z) => {
      if (z === 1 || z === H - 1) return brand.stripe;
      // a coloured block at both ends frames the name
      return x < 6 || x >= L - 6 ? brand.stripe : brand.field;
    },
    VoxKind.Flat,
  );
  for (let x = 4; x < L; x += 16) v.box(x, 0, 0, x + 2, 4, 1, STEEL_DARK);
  const x0 = Math.floor((L - textWidth(brand.text)) / 2);
  for (const y of [2, 3]) writeText(v, brand.text, brand.ink, { x: x0, y, zTop: H - 3 });
  return v;
}
