import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';

/** Team colours. All teams and names in the game are invented. */
export interface Livery {
  readonly body: Rgb;
  readonly accent: Rgb;
  readonly wing: Rgb;
  readonly helmet: Rgb;
}

/**
 * Outer size of the car model in full-detail voxels (16 per metre, 6.25 cm each):
 * 5.6 m long, 2.0 m wide, a little over 1 m to the top of the camera pod.
 */
export const CAR_LENGTH_VOX = 90;
export const CAR_WIDTH_VOX = 32;
export const CAR_HEIGHT_VOX = 17;

const W = CAR_WIDTH_VOX;
/** centre line: the car is symmetric about y = MID */
const MID = W / 2;
/** axle positions along the car; the wheelbase is 3.6 m */
const REAR_AXLE = 12;
const FRONT_AXLE = 70;
/** tyre radius: 0.72 m wheels */
const TYRE_R = 6;

const TYRE = 0x2a2a31;
const TYRE_WALL = 0x1b1b21;
const COMPOUND = 0xf2c230;
const RIM = 0x8f909c;
const HUB = 0x3d3e47;
const CARBON = 0x2b2c34;
const FLOOR = 0x1d1d23;
const DARK = 0x0d0d11;
const VISOR = 0x2b3f63;
const WHITE = 0xf2f0e6;
const TAIL_LIGHT = 0xf03038;
const STEEL = 0x9a9ca8;

/**
 * Open-wheel single seater. Model space: x from the rear wing (0) to the nose tip (89), y across, z up.
 * Proportions follow a current formula car: 3.6 m wheelbase, wide front wing, exposed wheels with wider
 * rears, long narrow nose, sidepods that fall away to the rear, engine cover with airbox and fin, halo,
 * high rear wing on a single pylon.
 */
export function buildFormulaCar(l: Livery): Vox {
  const v = new Vox(CAR_LENGTH_VOX, W, CAR_HEIGHT_VOX);
  const B = l.body;
  floor(v);
  sidepods(v, B);
  engineCover(v, B);
  monocoque(v, B);
  paintLivery(v, l);
  intakes(v);
  cockpit(v, l);
  suspension(v);
  for (const side of [-1, 1] as const) {
    wheel(v, REAR_AXLE, side, 7);
    wheel(v, FRONT_AXLE, side, 5);
  }
  frontWing(v, l);
  rearWing(v, l);
  return v;
}

/** A box given by its distance from the centre line, drawn on both sides of the car. */
function pair(
  v: Vox,
  x0: number,
  inner: number,
  z0: number,
  x1: number,
  outer: number,
  z1: number,
  paint: Rgb | null,
  kind: VoxKind = VoxKind.Solid,
): void {
  for (const [a, b] of [
    [MID + inner, MID + outer],
    [MID - outer, MID - inner],
  ] as const) {
    if (paint === null) v.cut(x0, a, z0, x1, b, z1);
    else v.box(x0, a, z0, x1, b, z1, paint, kind);
  }
}

/** A box centred on the car, `half` voxels to each side. */
function mid(
  v: Vox,
  x0: number,
  half: number,
  z0: number,
  x1: number,
  z1: number,
  paint: Rgb,
  kind: VoxKind = VoxKind.Solid,
): void {
  v.box(x0, MID - half, z0, x1, MID + half, z1, paint, kind);
}

/** The flat floor with its raised edges, the diffuser and the rear crash structure. */
function floor(v: Vox): void {
  mid(v, 20, 12, 1, 64, 2, FLOOR);
  mid(v, 64, 6, 1, 68, 2, FLOOR); // the floor narrows to the front bib
  mid(v, 6, 9, 1, 20, 2, FLOOR);
  // floor edge wings and fences in front of the sidepods
  pair(v, 30, 11, 2, 56, 12, 3, CARBON);
  for (const x of [58, 60, 62]) pair(v, x, 7, 2, x + 1, 11, 4, CARBON);
  // diffuser: rises to the back, with strakes
  for (let x = 6; x < 18; x++) mid(v, x, 8, 2, x + 1, 2 + Math.floor((18 - x) / 4), CARBON);
  for (const y of [-6, -3, 3, 6]) v.box(6, MID + y, 2, 14, MID + y + 1, 5, FLOOR);
  mid(v, 2, 2, 4, 14, 7, CARBON); // gearbox and crash structure
  mid(v, 0, 2, 5, 2, 8, TAIL_LIGHT, VoxKind.Emissive); // rain light
}

/** Sidepods: full height behind the intake, sloping down and tucking in towards the rear wheels. */
function sidepods(v: Vox, body: Rgb): void {
  for (let x = 22; x < 56; x++) {
    const t = (x - 22) / 33; // 0 at the back, 1 at the intake
    const outer = Math.round(6 + 5 * Math.min(1, t * 1.6));
    const top = Math.round(4 + 6 * Math.min(1, t * 1.35));
    pair(v, x, 2, 2, x + 1, outer, top, body);
    // undercut: the pod stands on a narrower base
    if (x > 34) pair(v, x, outer - 2, 2, x + 1, outer, 4, null);
    // the top edge is rounded off
    pair(v, x, outer - 1, top - 1, x + 1, outer, top, null);
  }
}

/** Engine cover: a spine that climbs from the gearbox to the airbox, with a fin on top. */
function engineCover(v: Vox, body: Rgb): void {
  for (let x = 14; x < 52; x++) {
    const t = (x - 14) / 37;
    const half = Math.round(2 + 3 * Math.min(1, t * 1.5));
    const top = Math.round(7 + 7 * Math.min(1, t * 1.25));
    mid(v, x, half, 2, x + 1, top, body);
    pair(v, x, half - 1, top - 1, x + 1, half, top, null); // rounded shoulders
    if (x < 40) mid(v, x, 1, top, x + 1, top + 1, body); // shark fin
  }
  mid(v, 44, 3, 14, 51, 15, body); // roll hoop
}

/** The survival cell and the nose: narrows and drops all the way to the wing. */
function monocoque(v: Vox, body: Rgb): void {
  for (let x = 52; x < 90; x++) {
    const t = (x - 52) / 37;
    const half = x < 62 ? 6 : Math.max(1, Math.round(6 - 5 * ((x - 62) / 27)));
    const top = Math.round(10 - 7 * t * t - 1.2 * t);
    const bottom = x > 80 ? 1 : 2;
    mid(v, x, half, bottom, x + 1, Math.max(bottom + 1, top), body);
    if (half > 2) pair(v, x, half - 1, top - 1, x + 1, half, top, null);
  }
}

/** Paint the bodywork: stripes, a number roundel, a panel for a (made up) sponsor. */
function paintLivery(v: Vox, l: Livery): void {
  const B = l.body;
  v.repaint((x, y, z, c, top) => {
    if (c !== B) return null;
    const off = Math.abs(y + 0.5 - MID);
    if (x >= 84) return l.accent; // nose tip
    if (top && off < 1 && x >= 14 && x < 44) return l.accent; // fin and spine
    if (top && x >= 72 && x < 78 && off < 3) return WHITE; // number roundel on the nose
    if (top && x >= 62 && x < 70 && off >= 2 && off < 4) return l.accent; // nose stripes
    if (top && x >= 40 && x < 50 && off >= 6 && off < 10) return l.wing; // sidepod panel
    if (top && x >= 30 && x < 40 && off >= 5 && off < 7) return l.accent; // pod stripe to the rear
    if (!top && z >= 5 && z <= 6 && x >= 36 && x < 54 && off >= 9) return l.accent; // side band
    if (!top && z >= 9 && z <= 11 && x >= 24 && x < 40 && off >= 2) return WHITE; // cover number
    return null;
  });
}

/** Openings: radiator intakes, airbox, cooling louvres, exhaust. */
function intakes(v: Vox): void {
  pair(v, 55, 4, 5, 56, 10, 9, DARK);
  mid(v, 51, 2, 11, 52, 14, DARK);
  for (const x of [34, 37, 40]) pair(v, x, 5, 6, x + 1, 8, 12, CARBON);
  mid(v, 12, 1, 6, 14, 8, DARK);
  mid(v, 46, 1, 15, 49, 16, CARBON); // camera pod
  v.box(46, MID - 1, 16, 48, MID + 1, 17, COMPOUND);
}

/** Cockpit opening, driver, headrest, halo and mirrors. */
function cockpit(v: Vox, l: Livery): void {
  mid(v, 52, 4, 8, 63, 12, DARK); // clear the opening
  v.cut(52, MID - 4, 8, 63, MID + 4, 12);
  mid(v, 52, 4, 7, 63, 8, DARK);
  pair(v, 52, 4, 8, 60, 5, 10, l.body); // cockpit sides
  mid(v, 52, 3, 8, 54, 11, CARBON); // headrest
  v.ellipsoid(56.5, MID, 10.6, 2.6, 2.6, 2.6, l.helmet);
  v.box(58, MID - 2, 10, 59, MID + 2, 12, VISOR);
  v.box(55, MID - 1, 12, 58, MID + 1, 13, l.accent); // helmet stripe
  mid(v, 60, 2, 8, 62, 9, CARBON); // steering wheel
  // halo: two arms from behind the driver's shoulders to a centre pillar ahead of him
  for (const side of [-1, 1]) {
    v.line(52, MID + side * 5, 11, 59, MID + side * 4, 12, CARBON);
    v.line(59, MID + side * 4, 12, 63, MID + side, 12, CARBON);
  }
  v.box(63, MID - 1, 9, 65, MID + 1, 13, CARBON);
  // mirrors on stalks
  pair(v, 60, 6, 9, 61, 9, 10, CARBON);
  pair(v, 60, 8, 9, 62, 11, 11, l.accent);
}

/** Wishbones and track rods, front and rear. */
function suspension(v: Vox): void {
  for (const x of [66, 73]) pair(v, x, 3, 6, x + 1, 12, 7, CARBON);
  pair(v, 70, 3, 4, 71, 12, 5, STEEL);
  for (const x of [8, 15]) pair(v, x, 3, 6, x + 1, 10, 7, CARBON);
  pair(v, 12, 2, 4, 13, 10, 5, STEEL);
}

/** A tyre on its wheel: round from the side, with a wheel cover, a hub and compound marks on the wall. */
function wheel(v: Vox, axle: number, side: -1 | 1, width: number): void {
  const y0 = side < 0 ? 0 : W - width;
  const outer = side < 0 ? 0 : W - 1;
  for (let dz = 0; dz < 2 * TYRE_R; dz++)
    for (let dx = -TYRE_R; dx < TYRE_R; dx++) {
      const r = Math.hypot(dx + 0.5, dz + 0.5 - TYRE_R);
      if (r > TYRE_R) continue;
      v.box(axle + dx, y0, dz, axle + dx + 1, y0 + width, dz + 1, TYRE);
      // the outer wall: tyre, compound band, wheel cover, hub
      const wall = r < 1.3 ? HUB : r < 3.6 ? RIM : r > 4.3 && r < 5.2 ? COMPOUND : TYRE_WALL;
      const marked = wall !== COMPOUND || Math.abs(dx + 0.5) > 2.5;
      v.set(axle + dx, outer, dz, marked ? wall : TYRE_WALL);
    }
  // brake duct between wheel and body
  const inner = side < 0 ? width : W - width - 2;
  v.box(axle - 2, inner, 3, axle + 2, inner + 2, 9, CARBON);
}

/** Front wing: three elements stepping up towards the wheels, endplates, and the nose over the middle. */
function frontWing(v: Vox, l: Livery): void {
  pair(v, 85, 1, 1, 90, 15, 2, l.body, VoxKind.Flat);
  pair(v, 82, 2, 2, 86, 15, 3, l.accent, VoxKind.Flat);
  pair(v, 80, 4, 3, 83, 15, 4, l.body, VoxKind.Flat);
  pair(v, 79, 15, 1, 90, 16, 6, l.wing, VoxKind.Flat); // endplates
  pair(v, 79, 13, 4, 82, 15, 5, l.accent, VoxKind.Flat); // dive planes
}

/** Rear wing: endplates, main plane and flap, beam wing, the pylon that carries it. */
function rearWing(v: Vox, l: Livery): void {
  pair(v, 0, 9, 4, 11, 10, 16, l.wing, VoxKind.Flat);
  pair(v, 2, 9, 9, 8, 10, 12, l.accent, VoxKind.Flat); // endplate panel
  mid(v, 2, 9, 13, 10, 14, l.body, VoxKind.Flat);
  mid(v, 0, 9, 15, 6, 16, l.accent, VoxKind.Flat);
  mid(v, 1, 9, 14, 3, 15, l.accent, VoxKind.Flat);
  mid(v, 4, 9, 8, 10, 9, CARBON, VoxKind.Flat); // beam wing
  mid(v, 8, 1, 7, 14, 13, CARBON); // pylon
}

export const LIVERIES: readonly Livery[] = [
  { body: 0x12a5c8, accent: 0xf2f0e6, wing: 0x0c6f8a, helmet: 0xf2c230 }, // Xəzər
  { body: 0xd8342b, accent: 0xf6c42d, wing: 0x8f1f1a, helmet: 0xf2f0e6 }, // Alov
  { body: 0x2f9b4f, accent: 0xf2f0e6, wing: 0x1e6a35, helmet: 0xd8342b }, // Şirvan
  { body: 0x23262e, accent: 0xe8762c, wing: 0x16181d, helmet: 0xe8762c }, // Qobustan
  { body: 0xf2f0e6, accent: 0x2456c9, wing: 0x2456c9, helmet: 0x2456c9 }, // Abşeron
  { body: 0x6a3fb8, accent: 0xf2c230, wing: 0x452880, helmet: 0xf2f0e6 }, // Qəbələ
];
