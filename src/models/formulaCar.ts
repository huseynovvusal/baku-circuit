import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';

/** Team colours. All teams and names in the game are invented. */
export interface Livery {
  readonly body: Rgb;
  readonly accent: Rgb;
  readonly wing: Rgb;
  readonly helmet: Rgb;
}

/** Outer size of the car model in voxels (0.125 m each): 5.6 m long, 2.0 m wide, 1.1 m to the camera pod. */
export const CAR_LENGTH_VOX = 45;
export const CAR_WIDTH_VOX = 16;
export const CAR_HEIGHT_VOX = 9;

const W = CAR_WIDTH_VOX;
const TYRE = 0x17171c;
const TYRE_WALL = 0x2d2d36;
const COMPOUND = 0xf2c230;
const RIM = 0x9a9aa6;
const CARBON = 0x26262e;
const FLOOR = 0x1c1c22;
const DARK = 0x0e0e12;
const VISOR = 0x27364f;
const WHITE = 0xf2f0e6;
const TAIL_LIGHT = 0xe0262c;

/**
 * Open-wheel single seater. Model space: x from the rear wing (0) to the nose tip (44), y across, z up.
 * Proportions follow a current formula car: 3.6 m wheelbase, wide front wing, exposed wheels with wider
 * rears, narrow nose, undercut sidepods, engine cover with airbox, halo, high rear wing.
 */
export function buildFormulaCar(l: Livery): Vox {
  const v = new Vox(CAR_LENGTH_VOX, W, CAR_HEIGHT_VOX);
  /** A box and its mirror image across the centre line. */
  const pair = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    paint: Rgb | null,
    kind: VoxKind = VoxKind.Solid,
  ): void => {
    for (const [a, b] of [
      [y0, y1],
      [W - y1, W - y0],
    ] as const) {
      if (paint === null) v.cut(x0, a, z0, x1, b, z1);
      else v.box(x0, a, z0, x1, b, z1, paint, kind);
    }
  };

  // floor, diffuser, gearbox and crash structure
  v.box(9, 3, 0, 32, 13, 1, FLOOR);
  v.box(32, 5, 0, 35, 11, 1, FLOOR);
  v.box(4, 4, 0, 9, 12, 1, FLOOR);
  v.box(3, 5, 1, 6, 11, 2, CARBON);
  v.box(3, 7, 1, 10, 9, 3, CARBON);

  // bodywork, all in the body colour first so the livery can be painted over it
  const B = l.body;
  v.box(9, 5, 1, 15, 11, 3, B); // coke-bottle rear
  v.box(12, 4, 1, 15, 12, 3, B);
  v.box(15, 3, 1, 27, 13, 4, B); // sidepods
  pair(15, 3, 1, 27, 4, 2, null); // undercut
  pair(15, 3, 3, 19, 5, 4, null); // pods fall away to the rear
  v.box(7, 7, 3, 10, 9, 4, B); // engine cover
  v.box(10, 6, 3, 25, 10, 5, B);
  v.box(11, 7, 5, 24, 9, 6, B);
  v.box(21, 6, 5, 25, 10, 7, B); // airbox
  v.box(22, 7, 7, 25, 9, 8, B);
  v.box(25, 6, 1, 34, 10, 4, B); // monocoque
  pair(25, 6, 4, 29, 7, 5, B); // cockpit sides
  v.box(34, 6, 1, 38, 10, 3, B); // nose
  v.box(38, 7, 1, 43, 9, 3, B);
  v.cut(41, 7, 2, 43, 9, 3);
  v.box(43, 7, 1, 45, 9, 2, B);

  v.repaint((x, y, z, c, top) => {
    if (c !== B) return null;
    if (top && (y === 7 || y === 8) && x >= 9 && x <= 20) return l.accent; // stripe down the spine
    if (top && z === 3 && x >= 20 && (y <= 4 || y >= 11)) return l.accent; // sidepod shoulders
    if (z === 2 && (y === 3 || y === 12) && x >= 17 && x <= 23) return l.accent; // side band
    if (top && (y === 7 || y === 8) && (x === 35 || x === 36)) return WHITE; // number plate
    if (x >= 43) return l.accent; // nose tip
    return null;
  });

  // intakes and cooling louvres
  pair(26, 4, 2, 27, 6, 4, DARK);
  v.box(24, 7, 6, 25, 9, 8, DARK);
  for (const x of [17, 19, 21]) pair(x, 5, 3, x + 1, 7, 4, CARBON);
  v.box(22, 7, 8, 24, 9, 9, CARBON); // camera pod
  v.box(8, 7, 2, 9, 9, 3, DARK); // exhaust

  // cockpit: opening, headrest, helmet, halo, mirrors
  v.box(25, 7, 3, 30, 9, 4, DARK);
  v.box(25, 7, 4, 26, 9, 5, CARBON);
  v.box(26, 7, 4, 28, 9, 6, l.helmet);
  v.set(27, 7, 4, VISOR).set(27, 8, 4, VISOR);
  pair(25, 6, 5, 29, 7, 6, CARBON);
  v.box(29, 7, 5, 30, 9, 6, CARBON);
  v.box(30, 7, 4, 31, 9, 5, CARBON);
  pair(28, 5, 4, 29, 6, 5, CARBON);
  pair(28, 4, 4, 29, 5, 5, l.accent);

  // suspension arms
  for (const x of [5, 8]) pair(x, 4, 2, x + 1, 7, 3, CARBON);
  for (const x of [33, 36]) pair(x, 3, 2, x + 1, 6, 3, CARBON);

  // wheels: 0.75 m tall, rears 0.5 m wide, fronts 0.375 m
  wheel(v, 3, 0, 4);
  wheel(v, 3, W - 4, 4);
  wheel(v, 32, 0, 3);
  wheel(v, 32, W - 3, 3);

  // front wing: main plane, two flaps a side, endplates
  v.box(40, 1, 0, 45, 15, 1, l.wing, VoxKind.Flat);
  pair(44, 1, 0, 45, 4, 1, null);
  pair(39, 1, 1, 42, 6, 2, l.accent, VoxKind.Flat);
  pair(39, 2, 2, 40, 6, 3, l.wing, VoxKind.Flat);
  pair(39, 0, 0, 45, 1, 3, l.accent, VoxKind.Flat);

  // rear wing: endplates, main plane, flap, beam wing, pylon, rain light
  pair(0, 4, 2, 5, 5, 8, l.accent, VoxKind.Flat);
  v.box(1, 5, 6, 5, 11, 7, l.wing, VoxKind.Flat);
  v.box(0, 5, 7, 3, 11, 8, l.body, VoxKind.Flat);
  v.box(0, 7, 7, 3, 9, 8, WHITE, VoxKind.Flat);
  v.box(2, 5, 3, 4, 11, 4, CARBON, VoxKind.Flat);
  v.box(3, 7, 3, 5, 9, 6, CARBON);
  v.box(2, 7, 2, 3, 9, 3, TAIL_LIGHT, VoxKind.Emissive);
  return v;
}

/** A tyre on its rim: round in side view, rim and compound marks on the outer face. */
function wheel(v: Vox, x0: number, y0: number, width: number): void {
  v.box(x0 + 1, y0, 0, x0 + 5, y0 + width, 1, TYRE);
  v.box(x0, y0, 1, x0 + 6, y0 + width, 5, TYRE);
  v.box(x0 + 1, y0, 5, x0 + 5, y0 + width, 6, TYRE);
  const outer = y0 === 0 ? 0 : W - 1;
  v.box(x0 + 1, outer, 1, x0 + 5, outer + 1, 5, TYRE_WALL);
  v.box(x0 + 2, outer, 2, x0 + 4, outer + 1, 4, RIM);
  for (const [dx, dz] of [
    [1, 1],
    [4, 1],
    [1, 4],
    [4, 4],
  ] as const)
    v.set(x0 + dx, outer, dz, COMPOUND);
}

export const LIVERIES: readonly Livery[] = [
  { body: 0x12a5c8, accent: 0xf2f0e6, wing: 0x0c6f8a, helmet: 0xf2c230 }, // Xəzər
  { body: 0xd8342b, accent: 0xf6c42d, wing: 0x8f1f1a, helmet: 0xf2f0e6 }, // Alov
  { body: 0x2f9b4f, accent: 0xf2f0e6, wing: 0x1e6a35, helmet: 0xd8342b }, // Şirvan
  { body: 0x23262e, accent: 0xe8762c, wing: 0x16181d, helmet: 0xe8762c }, // Qobustan
  { body: 0xf2f0e6, accent: 0x2456c9, wing: 0x2456c9, helmet: 0x2456c9 }, // Abşeron
  { body: 0x6a3fb8, accent: 0xf2c230, wing: 0x452880, helmet: 0xf2f0e6 }, // Qəbələ
];
