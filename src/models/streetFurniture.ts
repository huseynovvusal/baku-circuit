import { shade, type Rgb } from '@/core/color';
import { fx, vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import type { Sponsor } from '@/brands/brands';
import { LOGO_SIZES, logoPixels, type LogoImage } from '@/brands/logo';
import { TITLE_SPONSOR } from '@/brands/placement';
import { printLogo, sponsor } from './brands';
import { MARSHAL_OUTFIT, standingFigure } from './people';
import { textWidth, writeText } from './pixelFont';
import { latticeColumn, STEEL, STEEL_DARK, trussBeam } from './truss';

/**
 * Things that stand beside a street circuit. Convention for everything with a front: the front looks towards
 * +y. Model x runs along the long side. Every model is centred on the model centre unless noted. The lamp,
 * boards and marshal posts are full detail (16 voxels per metre); the gantries that span the track are on
 * the coarse grid (8 per metre), see propSpecs for why.
 */

const POLE: Rgb = 0x26282e;
const GOLD: Rgb = 0xc9a04a;
const BLACK: Rgb = 0x1b1b20;
const WHITE: Rgb = 0xf2f0e6;
const LAMP_GLASS: Rgb = 0xfff1c2;

// ---------------------------------------------------------------- street lamp

export const LAMP_HEIGHT_M = 9.5;
/** how far each arm reaches from the pole to the middle of its lantern */
export const LAMP_ARM_M = 1.25;

/**
 * Lamp post of the boulevard and the avenue, full detail: a black fluted pole on a heavy base with gilded
 * rings, a scroll bracket at the top and a lantern hanging from each of two arms along model x.
 */
export function buildStreetLamp(): Vox {
  const H = fx(LAMP_HEIGHT_M);
  const arm = fx(LAMP_ARM_M);
  const S = 2 * (arm + 4);
  const D = 9;
  const v = new Vox(S, D, H);
  const c = S / 2;
  const cy = D / 2;
  // base: a plinth, a fat drum and a gilded collar, then the tapering shaft
  v.cylinder(c, cy, 0, 3, 4.4, POLE);
  v.cylinder(
    c,
    cy,
    3,
    20,
    (t) => 3.6 - t * 0.9,
    (_x, _y, z) => (z === 10 ? GOLD : POLE),
  );
  v.cylinder(c, cy, 20, 24, 2.6, (_x, _y, z) => (z === 21 ? GOLD : POLE));
  v.cylinder(
    c,
    cy,
    24,
    H - 10,
    (t) => 1.9 - t * 0.6,
    (x, _y, z) => (z === 40 || z === H - 12 ? GOLD : x === Math.floor(c) ? shade(POLE, 1.3) : POLE),
  );
  // finial on the top
  v.cylinder(c, cy, H - 10, H - 4, 1.4, POLE);
  v.cylinder(c, cy, H - 4, H, (t) => 1.3 - t * 0.6, GOLD);
  for (const dir of [-1, 1]) {
    // an arm that rises a little, with a scroll underneath
    for (let d = 1; d <= arm; d++) {
      const z = H - 12 + Math.round(Math.sin((d / arm) * 1.4) * 3);
      const x = c + dir * d - (dir < 0 ? 1 : 0);
      v.box(x, cy - 1, z, x + 1, cy + 1, z + 1, POLE);
    }
    for (let k = 0; k < 7; k++) {
      const a = (k / 6) * Math.PI;
      const x = Math.round(c + dir * (3 + 3 * (1 - Math.cos(a))));
      v.set(x - (dir < 0 ? 1 : 0), cy, H - 16 + Math.round(3 * Math.sin(a)), POLE);
    }
    // the lantern: a cap, four glass sides, a dark foot
    const lx = c + dir * arm;
    const top = H - 13;
    v.cylinder(lx, cy, top, top + 2, (t) => 2.8 - t * 1.6, POLE);
    v.box(lx - 2, cy - 2, top - 8, lx + 2, cy + 2, top, LAMP_GLASS, VoxKind.Emissive);
    for (const [ox, oy] of [
      [-2, -2],
      [1, -2],
      [-2, 1],
      [1, 1],
    ] as const)
      v.box(lx + ox, cy + oy, top - 8, lx + ox + 1, cy + oy + 1, top, POLE);
    v.cylinder(lx, cy, top - 10, top - 8, (t) => 1 + t * 1.6, POLE);
  }
  return v;
}

// ---------------------------------------------------------------- brake distance boards

export const BRAKE_DISTANCES = [200, 150, 100, 50] as const;
export type BrakeDistance = (typeof BRAKE_DISTANCES)[number];
export const BRAKE_BOARD_WIDTH_M = 1.5;
export const BRAKE_BOARD_HEIGHT_M = 2.5;

/**
 * Brake marker, full detail: a white board with a black border and tall black figures (the distance to the
 * corner in metres) on two posts, so it shows above the wall. The figures are on both faces and read
 * correctly from either side.
 */
export function buildBrakeBoard(distance: BrakeDistance): Vox {
  const W = fx(BRAKE_BOARD_WIDTH_M);
  const top = fx(BRAKE_BOARD_HEIGHT_M);
  const bottom = top - 20;
  const v = new Vox(W, 4, top);
  for (const x of [3, W - 5]) v.box(x, 1, 0, x + 2, 3, bottom, STEEL);
  // both faces two voxels thick: a single layer can drop out of the squashed view
  for (const y of [0, 2])
    v.box(
      0,
      y,
      bottom,
      W,
      y + 2,
      top,
      (x, _y, z) => (x === 0 || x === W - 1 || z === bottom || z === top - 1 ? BLACK : WHITE),
      VoxKind.Flat,
    );
  const text = String(distance);
  const w = textWidth(text, 'large');
  const pad = Math.floor((W - w) / 2);
  const opts = { font: 'large', stretch: 2, zTop: top - 3 } as const;
  writeText(v, text, BLACK, { ...opts, x: pad, y: 3, inward: -1 });
  writeText(v, text, BLACK, { ...opts, x: W - 1 - pad, y: 0, mirrored: true, inward: 1 });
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
const POST_GREEN: Rgb = 0x1f7a45;

export const MARSHAL_POST_WIDTH_M = 1.75;
export const MARSHAL_POST_DEPTH_M = 2;
export const MARSHAL_POST_HEIGHT_M = 4;

/**
 * Marshal post, full detail: a steel platform at wall height with an orange railing and a green number
 * board, a marshal in orange standing on it, and a light panel on a mast. The panel looks towards +y (place
 * it facing the oncoming cars).
 */
export function buildMarshalPost(signal: MarshalSignal = 'off', number = 7): Vox {
  const W = fx(MARSHAL_POST_WIDTH_M);
  const D = fx(MARSHAL_POST_DEPTH_M);
  const H = fx(MARSHAL_POST_HEIGHT_M);
  const deck = fx(1);
  const rail = deck + 17;
  const v = new Vox(W, D, H);
  // four legs with cross braces, a chequer-plate deck
  for (const x of [0, W - 2])
    for (const y of [0, D - 2]) v.box(x, y, 0, x + 2, y + 2, rail, STEEL_DARK);
  for (let z = 2; z < deck - 1; z++) {
    const t = Math.round(((z - 2) / (deck - 3)) * (D - 3));
    v.set(0, t, z, STEEL).set(W - 1, D - 1 - t, z, STEEL);
  }
  v.box(0, 0, deck - 1, W, D, deck, (x, y) => ((x + y) % 3 === 0 ? STEEL_DARK : STEEL));
  // number board on the front skirt
  v.box(1, D - 2, deck - 13, W - 1, D, deck - 1, POST_GREEN, VoxKind.Flat);
  const label = String(number);
  writeText(v, label, WHITE, {
    x: Math.floor((W - textWidth(label, 'large')) / 2),
    y: D - 1,
    zTop: deck - 4,
    font: 'large',
    inward: -1,
  });
  // orange hand rail on three sides, open at the back where the ladder is
  for (const z of [rail - 1, deck + 8]) {
    v.box(0, D - 2, z, W, D, z + 1, MARSHAL_ORANGE);
    v.box(0, 0, z, 2, D, z + 1, MARSHAL_ORANGE);
    v.box(W - 2, 0, z, W, D, z + 1, MARSHAL_ORANGE);
  }
  for (let z = 2; z < deck; z += 4) v.box(W / 2 - 3, 0, z, W / 2 + 3, 1, z + 1, STEEL);
  standingFigure(v, 9, 14, deck, MARSHAL_OUTFIT);
  // mast and light panel in the front corner
  v.box(W - 4, D - 6, deck, W - 2, D - 4, H - 14, POLE);
  v.box(W - 15, D - 7, H - 14, W, D - 4, H, BLACK);
  v.box(
    W - 14,
    D - 4,
    H - 13,
    W - 1,
    D - 2,
    H - 1,
    (x, _y, z) =>
      signal === 'off' ? ((x + z) % 2 === 0 ? 0x3a3e47 : 0x2c2f36) : SIGNAL_COLOUR[signal],
    signal === 'off' ? VoxKind.Flat : VoxKind.Emissive,
  );
  return v;
}

// ---------------------------------------------------------------- start gantry (coarse)

export const GANTRY_HEIGHT_M = 6.5;
export const GANTRY_DEPTH_M = 1;
/** clear width between the legs */
export const GANTRY_SPAN_M = 18;
export const START_LIGHT_PODS = 5;
const LIGHT_ON: Rgb = 0xff2a1c;
const LIGHT_OFF: Rgb = 0x4a1614;
const GREEN_ON: Rgb = 0x22e870;

export interface StartGantryOptions {
  /** clear span between the legs, metres */
  spanM?: number;
  /** how many of the five pods are lit, counted from the left as the grid sees them */
  lit?: number;
  /** the green lights of the formation lap: the lower lamp of every pod lit green */
  green?: boolean;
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
  lightPods(v, L / 2, D, beam, opts.lit ?? START_LIGHT_PODS, opts.green ?? false);
  // the official timekeeper's banner hangs under the beam either side of the lights, on both faces
  const logo = logoPixels(sponsor(TITLE_SPONSOR), 'small');
  const w = LOGO_SIZES.small.width;
  for (const x0 of [leg + 2, L - leg - 2 - w]) bothFaces(v, logo, x0, D, beam - 1);
  return v;
}

/** A logo on the front face (+y, at row D - 1) and mirrored on the back (row 0), so it reads from both sides. */
function bothFaces(v: Vox, logo: LogoImage, x0: number, D: number, zTop: number): void {
  printLogo(v, logo, { x: x0, y: D - 1, zTop, inward: -1 });
  printLogo(v, logo, { x: x0 + logo.width - 1, y: 0, zTop, mirrored: true, inward: 1 });
}

/**
 * Banner gantry across the track: the same frame with a deep printed banner on both faces of the beam and the
 * sponsor's banner logo three times along it, one coarse voxel per logo pixel (4.5 x 1.75 m each), reading
 * correctly from either side.
 */
export function buildBannerGantry(s: Sponsor, spanM: number = GANTRY_SPAN_M): Vox {
  const { v, L, D, H, leg } = gantryFrame(spanM);
  const logo = logoPixels(s, 'small');
  // the banner hangs a little below the beam: one edge row in the mark colour above and below the logo
  const z0 = H - logo.height - 2;
  const paint = (_x: number, _y: number, z: number): Rgb =>
    z === z0 || z === H - 1 ? s.mark : s.field;
  v.box(leg, 0, z0, L - leg, 2, H, paint, VoxKind.Flat);
  v.box(leg, D - 2, z0, L - leg, D, H, paint, VoxKind.Flat);
  const copies = 3;
  const slot = (L - 2 * leg) / copies;
  for (let i = 0; i < copies; i++)
    bothFaces(v, logo, Math.round(leg + i * slot + (slot - logo.width) / 2), D, H - 2);
  return v;
}

/**
 * Five pods hung under the beam. Each is a black housing with two lights on the front: red above and below
 * for the start, or the lower one green for the formation lap.
 */
function lightPods(
  v: Vox,
  cx: number,
  depth: number,
  beam: number,
  lit: number,
  green: boolean,
): void {
  const pitch = 9;
  const z0 = beam - 12;
  v.box(cx - 22, depth - 4, beam - 2, cx + 22, depth - 2, beam, BLACK);
  for (let i = 0; i < START_LIGHT_PODS; i++) {
    const x0 = Math.round(cx + (i - (START_LIGHT_PODS - 1) / 2) * pitch) - 3;
    v.box(x0, depth - 6, z0, x0 + 6, depth - 2, beam - 2, BLACK);
    for (const z of [z0 + 1, z0 + 6]) {
      const colour = green ? (z === z0 + 1 ? GREEN_ON : null) : i < lit ? LIGHT_ON : null;
      v.box(
        x0 + 1,
        depth - 2,
        z,
        x0 + 5,
        depth,
        z + 4,
        colour ?? LIGHT_OFF,
        colour === null ? VoxKind.Flat : VoxKind.Emissive,
      );
    }
  }
}

// ---------------------------------------------------------------- advertising board

export const AD_BOARD_LENGTH_M = 6;
export const AD_BOARD_HEIGHT_M = 1.125;

/** The sponsors of the advertising boards adBoard0..2. */
export const AD_SPONSORS: readonly string[] = ['tapdim', 'xettat', 'qepik'];

/**
 * Track-side advertising board, 6 m long, full detail: printed on the front (+y), a grey frame on legs at
 * the back. Boards tile end to end. The sponsor's banner logo appears twice.
 */
export function buildAdBoard(s: Sponsor): Vox {
  const L = fx(AD_BOARD_LENGTH_M);
  const H = fx(AD_BOARD_HEIGHT_M);
  const v = new Vox(L, 6, H);
  v.box(0, 2, 2, L, 4, H, (x, _y, z) => (x % 16 === 0 || z === H - 1 ? STEEL_DARK : 0xc9c9c4));
  v.box(0, 4, 2, L, 6, H, (_x, _y, z) => (z === 2 || z === H - 1 ? s.mark : s.field), VoxKind.Flat);
  for (let x = 6; x < L; x += 24) v.box(x, 0, 0, x + 2, 6, 2, STEEL_DARK);
  const logo = logoPixels(s, 'small');
  for (const mid of [L / 4, (3 * L) / 4])
    printLogo(v, logo, { x: Math.round(mid - logo.width / 2), y: 5, zTop: H - 2, inward: -1 });
  return v;
}
