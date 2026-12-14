import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';

/** Team colours. All teams and names in the game are invented. */
export interface Livery {
  readonly body: Rgb;
  readonly accent: Rgb;
  readonly wing: Rgb;
  readonly helmet: Rgb;
}

/** Outer size of the car model in voxels (0.2 m each): 5.6 m long, 2.0 m wide. */
export const CAR_LENGTH_VOX = 28;
export const CAR_WIDTH_VOX = 10;

const TYRE = 0x17171c;
const TYRE_WALL = 0x2b2b33;
const RIM = 0x8d8d99;
const CARBON = 0x26262e;
const FLOOR = 0x1c1c22;
const COCKPIT = 0x101014;
const TAIL_LIGHT = 0xe0262c;

/**
 * Open-wheel single seater. Model space: x from the rear wing (0) to the nose tip (27), y across, z up.
 * Proportions follow a current formula car: wide front wing, exposed wheels, narrow nose, sidepods,
 * engine cover with airbox, halo, high rear wing.
 */
export function buildFormulaCar(l: Livery): Vox {
  const v = new Vox(CAR_LENGTH_VOX, CAR_WIDTH_VOX, 7);
  // floor and plank
  v.box(4, 2, 0, 21, 8, 1, FLOOR);
  v.box(1, 3, 0, 4, 7, 1, FLOOR); // diffuser
  // wheels: rear 0.8 m x 0.4 m, front 0.8 m x 0.4 m, 0.7 m tall
  for (const [x0, y0] of [
    [3, 0],
    [3, 8],
    [20, 0],
    [20, 8],
  ] as const) {
    v.box(x0, y0, 0, x0 + 4, y0 + 2, 3, TYRE);
    v.box(x0 + 1, y0, 3, x0 + 3, y0 + 2, 4, TYRE);
    const outer = y0 === 0 ? 0 : 9;
    v.set(x0 + 1, outer, 1, RIM)
      .set(x0 + 2, outer, 1, RIM)
      .set(x0 + 1, outer, 2, RIM)
      .set(x0 + 2, outer, 2, RIM);
    v.set(x0, outer, 2, TYRE_WALL).set(x0 + 3, outer, 2, TYRE_WALL);
  }
  // suspension arms
  for (const x of [4, 6, 21, 23]) v.box(x, 2, 2, x + 1, 8, 3, CARBON);
  // sidepods and body
  v.box(8, 2, 1, 16, 8, 3, l.body);
  v.box(16, 3, 1, 18, 7, 3, l.body);
  v.box(8, 2, 2, 9, 8, 3, l.accent); // rear edge of the pods
  v.cut(15, 2, 2, 16, 3, 3).cut(15, 7, 2, 16, 8, 3); // intakes
  v.set(15, 2, 1, COCKPIT).set(15, 7, 1, COCKPIT);
  // engine cover, narrowing to the gearbox
  v.box(3, 4, 1, 8, 6, 3, l.body);
  v.box(6, 3, 1, 12, 7, 4, l.body);
  v.box(8, 4, 4, 13, 6, 5, l.body);
  v.box(11, 4, 5, 13, 6, 6, l.accent); // airbox
  v.box(5, 4, 3, 8, 6, 4, l.accent); // shark fin base
  // cockpit and halo
  v.box(13, 4, 3, 17, 6, 4, COCKPIT);
  v.box(14, 4, 3, 16, 6, 5, l.helmet);
  v.set(13, 3, 4, CARBON).set(13, 6, 4, CARBON).set(14, 3, 4, CARBON).set(14, 6, 4, CARBON);
  v.set(15, 3, 4, CARBON).set(15, 6, 4, CARBON).set(16, 4, 4, CARBON).set(16, 5, 4, CARBON);
  // nose
  v.box(17, 4, 1, 22, 6, 3, l.body);
  v.box(18, 4, 2, 22, 6, 3, l.accent);
  v.box(22, 4, 1, 26, 6, 2, l.body);
  // front wing
  v.box(25, 0, 0, 27, 10, 1, l.wing, VoxKind.Flat);
  v.box(26, 1, 1, 28, 9, 2, l.wing, VoxKind.Flat);
  v.cut(26, 4, 1, 28, 6, 2);
  v.box(26, 4, 1, 27, 6, 2, l.body);
  v.box(24, 0, 0, 28, 1, 3, l.accent, VoxKind.Flat);
  v.box(24, 9, 0, 28, 10, 3, l.accent, VoxKind.Flat);
  // rear wing
  v.box(0, 1, 2, 3, 2, 6, l.accent, VoxKind.Flat);
  v.box(0, 8, 2, 3, 9, 6, l.accent, VoxKind.Flat);
  v.box(0, 2, 5, 3, 8, 6, l.wing, VoxKind.Flat);
  v.box(1, 2, 4, 3, 8, 5, CARBON, VoxKind.Flat);
  v.box(1, 4, 1, 3, 6, 4, CARBON); // pylon and crash structure
  v.set(0, 4, 2, TAIL_LIGHT, VoxKind.Emissive).set(0, 5, 2, TAIL_LIGHT, VoxKind.Emissive);
  return v;
}

export const LIVERIES: readonly Livery[] = [
  { body: 0x12a5c8, accent: 0xf2f0e6, wing: 0x0c6f8a, helmet: 0xf2c230 }, // Xəzər
  { body: 0xd8342b, accent: 0xf6c42d, wing: 0x8f1f1a, helmet: 0xf2f0e6 }, // Alov
  { body: 0x2f9b4f, accent: 0xf2f0e6, wing: 0x1e6a35, helmet: 0xd8342b }, // Şirvan
  { body: 0x23262e, accent: 0xe8762c, wing: 0x16181d, helmet: 0xe8762c }, // Qobustan
  { body: 0xf2f0e6, accent: 0x2456c9, wing: 0x2456c9, helmet: 0x2456c9 }, // Abşeron
  { body: 0x6a3fb8, accent: 0xf2c230, wing: 0x452880, helmet: 0xf2f0e6 }, // Qəbələ
];
