import { shade, type Rgb } from '@/core/color';
import { TAU } from '@/core/math';
import { fx, vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import type { Brand } from './brands';
import { LIGHT } from './paint';
import { textWidth, writeText } from './pixelFont';
import { latticeColumn, STEEL, STEEL_DARK, trussBeam } from './truss';

/**
 * Temporary buildings and equipment of a street-circuit paddock. Everything with a front looks towards +y.
 */

const WHITE: Rgb = 0xf4f2ec;
const WALL: Rgb = 0xe6e3da;
const BLACK: Rgb = 0x14161c;

/** Brightness of a face whose outward direction is (nx, ny): more where it looks at the light. */
const facing = (nx: number, ny: number, strength: number): number =>
  1 + strength * (nx * LIGHT.x + ny * LIGHT.y);

// ---------------------------------------------------------------- big screen

export const SCREEN_WIDTH_M = 8;
export const SCREEN_HEIGHT_M = 5;
export const SCREEN_TOWER_HEIGHT_M = 9;
export const SCREEN_TOWER_DEPTH_M = 2;

/** One line of the timing list on the big screen: a driver's three-letter code and the team colour. */
export interface ScreenRow {
  readonly code: string;
  readonly colour: Rgb;
}

/** Rows shown when no field is given. */
const DEFAULT_ROWS: readonly ScreenRow[] = [
  { code: 'NUR', colour: 0x12a5c8 },
  { code: 'LƏK', colour: 0xd8342b },
  { code: 'ALO', colour: 0x2f9b4f },
  { code: 'VƏZ', colour: 0xe8762c },
  { code: 'OCA', colour: 0x6a3fb8 },
];

const SCREEN_HEADER: Rgb = 0x5c1218;
const SCREEN_LIST: Rgb = 0x0b0d12;
const SCREEN_TEXT: Rgb = 0xf2f0e6;
const LIST_WIDTH = 23;
const HEADER = 7;
const ROW = 6;

/**
 * The picture on the screen, as the trackside screens at Baku show the world feed: a purple header, a black
 * timing column on the left (filled in by buildBigScreen) and on the right the TV picture: the car in front
 * seen from behind between the walls, the street and the Flame Towers against the sky. u right, w down.
 */
function screenPicture(u: number, w: number, lead: Rgb): Rgb {
  if (w < HEADER) return SCREEN_HEADER;
  if (u < LIST_WIDTH) return u === LIST_WIDTH - 1 ? 0x1c2030 : SCREEN_LIST;
  const p = u - LIST_WIDTH; // 0 .. 40 across the picture
  const c = 20; // the vanishing point
  // three flame-shaped towers on the hill, blue glass
  for (const [x0, top, half] of [
    [6, 9, 3],
    [11, 8, 3.5],
    [16, 10, 2.5],
  ] as const) {
    const narrow = half * Math.min(1, (w - top + 1) / 4);
    if (w >= top && w < 17 && Math.abs(p - x0) < narrow)
      return (p + w) % 4 === 0 ? 0x7fb3e0 : 0x3f6f9e;
  }
  if (w < 15) return w < 11 ? 0x8fc6ef : 0xa9d3f2; // sky
  if (w < 18) return (p >> 2) % 3 === 0 ? 0xb9a67c : 0xd8c79c; // the street front
  // the road narrows to the vanishing point; walls in red boards either side
  const half = 2 + (w - 18) * 1.25;
  const d = Math.abs(p - c);
  if (d > half + 2.5) return 0x8a8a80; // pavement
  if (d > half) return (w + (p >> 1)) % 4 === 0 ? 0xf2f0e6 : 0xc8202f; // wall boards
  // the car ahead, from behind: rear wing, body in its colour, wide tyres, the red rain light
  const cu = p - c;
  if (w >= 26 && w < 28 && Math.abs(cu) <= 6) return BLACK;
  if (w >= 28 && w < 33) {
    if (Math.abs(cu) >= 4 && Math.abs(cu) <= 6) return 0x1a1b20; // tyres
    if (Math.abs(cu) <= 2) return w === 31 && Math.abs(cu) === 0 ? 0xff2a2a : lead;
  }
  if (w >= 33 && w < 35 && Math.abs(cu) >= 4 && Math.abs(cu) <= 6) return 0x1a1b20;
  if (w >= 35 && Math.abs(cu) < 1) return 0xf2f0e6; // centre line
  return 0x55575f;
}

/**
 * Big screen for the spectators: an 8 x 5 m video wall hung in a truss tower 9 m high, with stays and ballast
 * behind. The screen is on the +y side and shows the world feed: the running order of the first five (team
 * colour and code) beside the picture of the leader.
 */
export function buildBigScreen(rows: readonly ScreenRow[] = DEFAULT_ROWS): Vox {
  const W = vx(SCREEN_WIDTH_M);
  const PH = vx(SCREEN_HEIGHT_M);
  const H = vx(SCREEN_TOWER_HEIGHT_M);
  const D = vx(SCREEN_TOWER_DEPTH_M);
  const leg = 5;
  const L = W + 2 * leg;
  const v = new Vox(L, D, H);
  const yLeg = D - 3 - leg;
  for (const x0 of [0, L - leg]) {
    latticeColumn(v, x0, yLeg, leg, leg, H);
    // stay to the ballast at the back
    for (const o of [0, 1]) v.line(x0 + 2, yLeg, vx(5.5) + o, x0 + 2, 1, 4 + o, STEEL_DARK);
    v.box(x0, 0, 0, x0 + leg, 4, 4, 0x9a9a94);
  }
  trussBeam(v, 0, L, yLeg, leg, H - 7, H);
  trussBeam(v, 0, L, yLeg, leg, vx(2.25), vx(2.25) + 6);
  const z1 = H - 8;
  const z0 = z1 - PH;
  const lead = rows[0]?.colour ?? 0x12a5c8;
  v.box(leg - 1, D - 4, z0 - 1, L - leg + 1, D - 2, z1 + 1, BLACK);
  v.box(
    leg,
    D - 2,
    z0,
    L - leg,
    D,
    z1,
    (x, _y, z) => screenPicture(x - leg, z1 - 1 - z, lead),
    VoxKind.Emissive,
  );
  const text = (t: string, ink: Rgb, x: number, zTop: number): void => {
    for (const y of [D - 2, D - 1]) writeText(v, t, ink, { x, y, zTop, kind: VoxKind.Emissive });
  };
  text('BAKI', SCREEN_TEXT, leg + 2, z1 - 1);
  text('12', 0xf2c230, L - leg - 9, z1 - 1);
  // the timing column: position, team colour bar, three-letter code
  rows.slice(0, Math.floor((PH - HEADER - 1) / ROW)).forEach((row, i) => {
    const zTop = z1 - 1 - HEADER - 1 - i * ROW;
    text(String(i + 1), SCREEN_TEXT, leg + 1, zTop);
    v.box(leg + 5, D - 2, zTop - 4, leg + 7, D, zTop + 1, row.colour, VoxKind.Emissive);
    text(row.code, SCREEN_TEXT, leg + 8, zTop);
  });
  return v;
}

// ---------------------------------------------------------------- pit building

export const PIT_MODULE_M = 8;
export const PIT_DEPTH_M = 12;
/** to the top of the parapet along the pit lane edge of the roof */
export const PIT_HEIGHT_M = 7.75;

const GLASS: Rgb = 0x2c4762;
const GLASS_LIGHT: Rgb = 0x5c86ad;
const GARAGE: Rgb = 0x2b2e35;
const ROOF: Rgb = 0xd9dad6;
/** The roof sign starts this far from the back edge, voxels. */
const SIGN_BACK = 10;

/** Relative luminance, 0..1 (sRGB weights, no gamma: good enough to pick a readable ink). */
const luma = (c: Rgb): number =>
  (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;

/** The ink if it stands out from the field, otherwise white or near-black, whichever does. */
export function readableInk(field: Rgb, ink: Rgb): Rgb {
  if (Math.abs(luma(ink) - luma(field)) >= 0.35) return ink;
  return luma(field) < 0.5 ? WHITE : BLACK;
}

/**
 * One 8 m bay of the temporary pit building, a long two-storey block as at Baku: a garage on the ground
 * floor open to the pit lane (+y), a fascia band with the team's name, a glazed hospitality floor with a
 * balcony, and a flat roof that runs on from bay to bay, so the bays read as one building. The roof carries
 * the team's sign in its colours, the name big enough to read from the race camera above: the letters run
 * across the bay (+y, left to right on screen when the camera looks down the pit lane), their tops towards +x.
 */
export function buildPitBuilding(brand: Brand, team?: Rgb): Vox {
  const L = vx(PIT_MODULE_M);
  const D = vx(PIT_DEPTH_M);
  const top = vx(PIT_HEIGHT_M);
  // roof slab two voxels thick under a one-voxel parapet along the lane edge
  const roof = top - 3;
  const floor = vx(3.75);
  const v = new Vox(L, D, top);
  const front = D - 4;
  v.box(0, 0, 0, L, front, roof, (x, y, z) => pitWall(x, y, z, L, front, floor, roof));
  // garage: a dark room behind a wide door, with a back wall in the team colour and a tyre rack
  v.cut(3, front - 40, 0, L - 3, front, floor - 4);
  v.box(3, front - 42, 0, L - 3, front - 40, floor - 4, (x, _y, z) =>
    z > 18 ? (team ?? 0x8d9199) : x % 12 < 2 ? GARAGE : 0x4a4f5a,
  );
  v.box(3, front - 40, 0, L - 3, front, 1, (x, y) =>
    y === front - 1 || x === 3 || x === L - 4
      ? brand.field
      : (x + y) % 16 === 0
        ? 0x4a4f58
        : 0x5c616b,
  );
  for (let x = 8; x < 22; x += 5) v.box(x, front - 40, 1, x + 4, front - 36, 6, BLACK);
  // fascia and balcony slab stick out over the pit lane
  v.box(
    0,
    front,
    floor - 1,
    L,
    D,
    floor + 8,
    (_x, _y, z) => (z === floor - 1 || z === floor + 7 ? brand.stripe : brand.field),
    VoxKind.Flat,
  );
  const ink = readableInk(brand.field, brand.ink);
  const pad = Math.floor((L - textWidth(brand.text, 'large')) / 2);
  for (const y of [D - 2, D - 1])
    writeText(v, brand.text, ink, { x: pad, y, zTop: floor + 6, font: 'large' });
  v.box(0, front, floor + 7, L, D, floor + 8, 0xb9bcc2);
  // balcony rail
  v.box(0, D - 2, floor + 13, L, D, floor + 14, STEEL, VoxKind.Flat);
  for (let x = 0; x < L; x += 8)
    v.box(x, D - 2, floor + 8, x + 1, D, floor + 13, STEEL, VoxKind.Flat);
  // flat roof over the whole bay, its edge shading the balcony; a white parapet along the lane edge
  v.box(0, 0, roof, L, D, roof + 2, (_x, y) => (y >= D - 2 ? WHITE : shade(ROOF, 0.9)));
  v.box(0, D - 2, roof + 2, L, D, top, WHITE);
  roofSign(v, brand, ink, SIGN_BACK, D - 3, roof + 1);
  return v;
}

/** The sign over the roof on layer z, from y0 (the back) to y1 (the lane): a field between two stripes, the name. */
function roofSign(v: Vox, brand: Brand, ink: Rgb, y0: number, y1: number, z: number): void {
  const L = v.sx;
  for (let y = 0; y < y1; y++)
    for (let x = 0; x < L; x++) {
      const c =
        y < y0 - 1
          ? shade(ROOF, (y & 7) === 0 ? 0.92 : 1)
          : y < y0 + 1 || y >= y1 - 2
            ? brand.stripe
            : brand.field;
      v.set(x, y, z, c, VoxKind.Flat);
    }
  const cols = textWidth(brand.text, 'large');
  if (cols === 0) return;
  const rows = 7;
  const span = y1 - 2 - (y0 + 1) - 6;
  // glyph pixels as wide as they fit across the bay, and 1 / 0.72 as long along it against the squashed view
  const colVox = Math.min(3, span / cols);
  const rowVox = Math.min((L - 10) / rows, colVox / 0.72);
  const yStart = y0 + 1 + 3 + (span - cols * colVox) / 2;
  const xTop = (L + rows * rowVox) / 2;
  let c0 = 0;
  for (const ch of brand.text) {
    const glyph = largeGlyph(ch);
    glyph?.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '#') continue;
        const ya = Math.round(yStart + (c0 + c) * colVox);
        const yb = Math.round(yStart + (c0 + c + 1) * colVox);
        const xa = Math.round(xTop - (r + 1) * rowVox);
        const xb = Math.round(xTop - r * rowVox);
        for (let y = ya; y < yb; y++)
          for (let x = xa; x < xb; x++) v.set(x, y, z, ink, VoxKind.Flat);
      }
    });
    c0 += 6;
  }
}

const glyphCache = new Map<string, readonly string[] | null>();

/** The rows of a large glyph ('#' ink), read back from the pixel font; null for a character it lacks. */
function largeGlyph(ch: string): readonly string[] | null {
  const hit = glyphCache.get(ch);
  if (hit !== undefined) return hit;
  const scratch = new Vox(5, 1, 7);
  writeText(scratch, ch, WHITE, { x: 0, y: 0, zTop: 6, font: 'large' });
  const rows: string[] = [];
  let any = false;
  for (let r = 0; r < 7; r++) {
    let row = '';
    for (let c = 0; c < 5; c++) {
      const ink = scratch.kindAt(c, 0, 6 - r) !== VoxKind.Empty;
      any ||= ink;
      row += ink ? '#' : '.';
    }
    rows.push(row);
  }
  const out = any ? rows : null;
  glyphCache.set(ch, out);
  return out;
}

/** Colour of the building's shell: glazing on the upper front, small windows and a band at the back. */
function pitWall(
  x: number,
  y: number,
  z: number,
  L: number,
  front: number,
  floor: number,
  roof: number,
): Rgb {
  const upper = z >= floor + 9 && z < roof - 2;
  if (y >= front - 2 && upper && x >= 2 && x < L - 2)
    return x % 10 < 1 ? WALL : (x + z) % 13 < 3 ? GLASS_LIGHT : GLASS;
  if (y < 2 && upper && z < floor + 18 && x % 16 >= 5 && x % 16 < 11) return GLASS;
  if (y < 2 && x >= 28 && x < 36 && z < 17) return 0x8d9199; // back door
  if (z >= floor && z < floor + 3) return 0xb9bcc2;
  return WALL;
}

// ---------------------------------------------------------------- tent and parasol

export const TENT_SIZE_M = 5;
export const TENT_HEIGHT_M = 5;
export const PARASOL_DIAMETER_M = 3;
export const PARASOL_HEIGHT_M = 2.75;

/**
 * White hospitality tent, 5 x 5 m: four posts, fabric walls on three sides and a peaked roof that sweeps up
 * to a point. The open side looks towards +y.
 */
export function buildTent(): Vox {
  const S = vx(TENT_SIZE_M);
  const H = vx(TENT_HEIGHT_M);
  const eaves = vx(2.5);
  const v = new Vox(S, S, H);
  const c = S / 2;
  const wallTone = (x: number, y: number): number =>
    y < 2 ? facing(0, -1, 0.14) : facing(x < 2 ? -1 : 1, 0, 0.14);
  v.box(0, 0, 0, S, S, eaves, (x, y, z) => shade(WHITE, wallTone(x, y) * (z % 8 === 7 ? 0.92 : 1)));
  v.cut(2, 2, 0, S - 2, S, eaves);
  for (const x of [0, S - 2]) v.box(x, S - 2, 0, x + 2, S, eaves, STEEL);
  // valance, then the roof: square rings that shrink quickly at first and slowly towards the peak
  v.box(0, 0, eaves - 3, S, S, eaves, (x, y) =>
    shade(WHITE, 0.86 * (y >= S - 2 ? facing(0, 1, 0.14) : wallTone(x, y))),
  );
  v.cut(2, 2, eaves - 3, S - 2, S - 2, eaves);
  for (let z = eaves; z < H; z++) {
    const t = (z - eaves) / (H - eaves - 1);
    const half = Math.max(1, c * (1 - t) * (1 - 0.55 * t));
    for (let y = Math.floor(c - half); y < c + half; y++)
      for (let x = Math.floor(c - half); x < c + half; x++) {
        const dx = x + 0.5 - c;
        const dy = y + 0.5 - c;
        const tone =
          Math.abs(dx) > Math.abs(dy)
            ? facing(Math.sign(dx), 0, 0.2)
            : facing(0, Math.sign(dy), 0.2);
        v.set(x, y, z, shade(WHITE, tone), VoxKind.Flat);
      }
  }
  return v;
}

/**
 * A white market parasol, 3 m across, full detail: eight lit panels with a scalloped valance, over a round
 * table with two chairs.
 */
export function buildParasol(): Vox {
  const R = fx(PARASOL_DIAMETER_M) / 2;
  const H = fx(PARASOL_HEIGHT_M);
  const S = 2 * R;
  const v = new Vox(S, S, H);
  // table: a foot, a column and a round top at 0.75 m
  v.cylinder(R, R, 0, 1, 4, 0x6b7078);
  v.cylinder(R, R, 11, 12, 7, WHITE);
  // two folding chairs either side of the table
  for (const dx of [-11, 8]) {
    v.box(R + dx, R - 3, 7, R + dx + 3, R + 3, 8, 0x2a2d33);
    for (const [ox, oy] of [
      [0, -3],
      [2, -3],
      [0, 2],
      [2, 2],
    ] as const)
      v.box(R + dx + ox, R + oy, 0, R + dx + ox + 1, R + oy + 1, 7, 0x2a2d33);
    const back = dx < 0 ? R + dx : R + dx + 2;
    v.box(back, R - 3, 8, back + 1, R + 3, 14, 0x2a2d33);
  }
  v.cylinder(R, R, 0, H - 1, 1, STEEL_DARK);
  const rim = H - 12;
  for (let z = rim - 2; z < H; z++) {
    const valance = z < rim;
    const r = valance ? R - 0.5 : Math.max(1, R * (1 - (z - rim) / (H - rim)) ** 0.9);
    v.cylinder(
      R,
      R,
      z,
      z + 1,
      r,
      (x, y) => {
        const a0 = Math.atan2(y + 0.5 - R, x + 0.5 - R);
        if (valance) {
          // only the outer ring hangs down, in scallops
          const d = Math.hypot(x + 0.5 - R, y + 0.5 - R);
          if (d < R - 2) return null;
          if (z === rim - 2 && Math.floor(((a0 + Math.PI) / TAU) * 32) % 2 === 0) return null;
          return shade(WHITE, 0.86);
        }
        // eight panels, each lit by the way it faces, seams a little darker
        const p = ((a0 / TAU) * 8 + 8) % 8;
        const panel = Math.round(p);
        const a = (panel / 8) * TAU;
        const seam = Math.abs(p - Math.floor(p) - 0.5) > 0.45;
        return shade(WHITE, facing(Math.cos(a), Math.sin(a), 0.2) * (seam ? 0.9 : 1));
      },
      VoxKind.Flat,
    );
  }
  return v;
}
