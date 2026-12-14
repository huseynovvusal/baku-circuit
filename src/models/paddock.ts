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

const TEAM_DOTS: readonly Rgb[] = [0x12a5c8, 0xd8342b, 0x2f9b4f, 0xe8762c, 0xf2f0e6, 0x6a3fb8];

/** The picture on the screen: a timing list on the left, a car on a street on the right. u right, w down. */
function screenPicture(u: number, w: number): Rgb {
  if (w < 6) return 0x101826;
  if (u < 20) {
    const row = Math.floor((w - 7) / 5);
    const inRow = (w - 7) % 5;
    if (w < 7 || inRow > 2 || row > 5) return 0x18233a;
    if (u >= 2 && u < 5) return TEAM_DOTS[row] ?? WHITE;
    return u >= 7 && u < 17 - ((row * 3) % 5) ? 0xe8ecf4 : 0x18233a;
  }
  if (w < 14) return 0x7fbfee; // sky
  if (w < 20) return (u >> 2) % 3 === 0 ? 0xb9a67c : 0xd8c79c; // buildings
  if (w < 22) return (u >> 1) % 2 === 0 ? 0xd8342b : 0xf2f0e6; // kerb
  const car = u >= 36 && u < 50 && w >= 26 && w < 31;
  if (car) return (u === 38 || u === 47) && (w === 26 || w === 30) ? BLACK : 0x12a5c8;
  return w > 34 && (u >> 2) % 2 === 0 && w < 36 ? 0xf2f0e6 : 0x4d4f58; // road and its centre line
}

/**
 * Big screen for the spectators: an 8 x 5 m video wall hung in a truss tower 9 m high, with stays and ballast
 * behind. The screen is on the +y side.
 */
export function buildBigScreen(): Vox {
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
  v.box(leg - 1, D - 4, z0 - 1, L - leg + 1, D - 2, z1 + 1, BLACK);
  v.box(
    leg,
    D - 2,
    z0,
    L - leg,
    D,
    z1,
    (x, _y, z) => screenPicture(x - leg, z1 - 1 - z),
    VoxKind.Emissive,
  );
  for (const y of [D - 2, D - 1])
    writeText(v, 'BAKI', 0xf2f0e6, { x: leg + 2, y, zTop: z1 - 1, kind: VoxKind.Emissive });
  for (const y of [D - 2, D - 1])
    writeText(v, '12', 0xf2c230, { x: L - leg - 9, y, zTop: z1 - 1, kind: VoxKind.Emissive });
  return v;
}

// ---------------------------------------------------------------- pit building

export const PIT_MODULE_M = 8;
export const PIT_DEPTH_M = 12;
export const PIT_HEIGHT_M = 8.75;

const GLASS: Rgb = 0x2c4762;
const GLASS_LIGHT: Rgb = 0x5c86ad;
const GARAGE: Rgb = 0x2b2e35;
const ROOF_RISE = 8;

/**
 * One 8 m bay of the temporary pit building: a garage on the ground floor, a fascia band with the name of the
 * team's sponsor, a glazed hospitality floor with a balcony above it and a white vaulted roof. The garage door
 * looks towards +y (the pit lane). Bays tile end to end along x.
 */
export function buildPitBuilding(brand: Brand, team?: Rgb): Vox {
  const L = vx(PIT_MODULE_M);
  const D = vx(PIT_DEPTH_M);
  const eaves = vx(PIT_HEIGHT_M) - ROOF_RISE;
  const floor = vx(3.75);
  const v = new Vox(L, D, eaves + ROOF_RISE);
  const front = D - 4;
  v.box(0, 0, 0, L, front, eaves, (x, y, z) => pitWall(x, y, z, L, front, floor, eaves));
  // garage: a dark room behind a wide door, with a lit back wall and a tyre rack
  v.cut(3, front - 40, 0, L - 3, front, floor - 4);
  v.box(3, front - 42, 0, L - 3, front - 40, floor - 4, (x, _y, z) =>
    z > 18 ? 0x8d9199 : x % 12 < 2 ? GARAGE : 0x4a4f5a,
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
  const pad = Math.floor((L - textWidth(brand.text, 'large')) / 2);
  for (const y of [D - 2, D - 1])
    writeText(v, brand.text, brand.ink, { x: pad, y, zTop: floor + 6, font: 'large' });
  v.box(0, front, floor + 7, L, D, floor + 8, 0xb9bcc2);
  // balcony rail
  v.box(0, D - 2, floor + 13, L, D, floor + 14, STEEL, VoxKind.Flat);
  for (let x = 0; x < L; x += 8)
    v.box(x, D - 2, floor + 8, x + 1, D, floor + 13, STEEL, VoxKind.Flat);
  vaultedRoof(v, L, D, eaves, team);
  return v;
}

/** Colour of the building's shell: glazing on the upper front, small windows and a band at the back. */
function pitWall(
  x: number,
  y: number,
  z: number,
  L: number,
  front: number,
  floor: number,
  eaves: number,
): Rgb {
  const upper = z >= floor + 9 && z < eaves - 3;
  if (y >= front - 2 && upper && x >= 2 && x < L - 2)
    return x % 10 < 1 ? WALL : (x + z) % 13 < 3 ? GLASS_LIGHT : GLASS;
  if (y < 2 && upper && z < floor + 18 && x % 16 >= 5 && x % 16 < 11) return GLASS;
  if (y < 2 && x >= 28 && x < 36 && z < 17) return 0x8d9199; // back door
  if (z >= floor && z < floor + 3) return 0xb9bcc2;
  return WALL;
}

/**
 * A white barrel vault across the bay, overhanging the balcony. The side that faces the light is brighter. A
 * team garage has its colour on the front third of the roof, the part seen from the pit lane and from above.
 */
function vaultedRoof(v: Vox, L: number, D: number, eaves: number, team?: Rgb): void {
  const band = Math.round(D * 0.62);
  for (let x = 0; x < L; x++) {
    const a = (Math.PI * (x + 0.5)) / L;
    const top = eaves + Math.max(1, Math.round(ROOF_RISE * Math.sin(a)));
    const tone = x === 0 || x === L - 1 ? 0.72 : facing(-Math.cos(a), 0, 0.22);
    for (let z = eaves; z < top; z++) {
      const k = z === top - 1 ? tone : tone * 0.9;
      v.box(x, 0, z, x + 1, band, z + 1, shade(WHITE, k), VoxKind.Flat);
      v.box(x, band, z, x + 1, D, z + 1, shade(team ?? WHITE, k), VoxKind.Flat);
    }
  }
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
