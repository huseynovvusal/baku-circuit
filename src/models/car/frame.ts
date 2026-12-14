import type { Rgb } from '@/core/color';
import { Vox, VoxKind } from '@/voxel/Vox';

/**
 * Outer size of the car model in full-detail voxels (16 per metre, 6.25 cm each):
 * 5.6 m long, 2.0 m wide, a little over 1 m to the top of the camera pod.
 */
export const CAR_LENGTH_VOX = 90;
export const CAR_WIDTH_VOX = 32;
export const CAR_HEIGHT_VOX = 17;

/** centre line: the car is symmetric about y = MID (the boundary between voxel rows 15 and 16) */
export const MID = CAR_WIDTH_VOX / 2;
/** axle positions along the car; the wheelbase is 3.6 m */
export const REAR_AXLE = 12;
export const FRONT_AXLE = 70;
/** tyre radius: 0.72 m wheels */
export const TYRE_R = 6;
/** tyre widths across the car: 0.44 m rears, 0.31 m fronts */
export const REAR_TYRE_W = 7;
export const FRONT_TYRE_W = 5;

/**
 * The two voxel rows that lie `k` rows out from the centre line: row 0 is the pair touching the centre.
 * Everything in the car is drawn through these so the two sides always match.
 */
export function rows(k: number): readonly [number, number] {
  return [MID + k, MID - 1 - k];
}

/** A box on both sides of the car, rows k0..k1 (k1 exclusive) out from the centre line. */
export function pair(
  v: Vox,
  x0: number,
  k0: number,
  z0: number,
  x1: number,
  k1: number,
  z1: number,
  paint: Rgb | null,
  kind: VoxKind = VoxKind.Solid,
): void {
  for (const [a, b] of [
    [MID + k0, MID + k1],
    [MID - k1, MID - k0],
  ] as const) {
    if (paint === null) v.cut(x0, a, z0, x1, b, z1);
    else v.box(x0, a, z0, x1, b, z1, paint, kind);
  }
}

/** A box centred on the car, `half` rows to each side. */
export function mid(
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

/**
 * A straight line drawn on both sides of the car; k is the row out from the centre line. The line is stepped
 * in rows, not in y, so both sides round the same way.
 */
export function pairLine(
  v: Vox,
  x0: number,
  k0: number,
  z0: number,
  x1: number,
  k1: number,
  z1: number,
  paint: Rgb,
  kind: VoxKind = VoxKind.Solid,
): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(k1 - k0), Math.abs(z1 - z0), 1) * 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = Math.round(x0 + (x1 - x0) * t);
    const z = Math.round(z0 + (z1 - z0) * t);
    for (const y of rows(Math.round(k0 + (k1 - k0) * t))) v.set(x, y, z, paint, kind);
  }
}

/** Linear profile through (x0, a) and (x1, b), clamped outside, rounded to whole voxels. */
export function ramp(x: number, x0: number, a: number, x1: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - x0) / (x1 - x0)));
  return Math.round(a + (b - a) * t);
}
