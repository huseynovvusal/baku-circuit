import type { Rgb } from '@/core/color';
import type { Vox } from '@/voxel/Vox';

/** Steel lattice parts shared by gantries, screens and scaffolds. */

export const STEEL: Rgb = 0x8e949c;
export const STEEL_DARK: Rgb = 0x5c6068;
const FOOT: Rgb = 0x9a9a94;

/** A lattice column: four corner tubes with rings and diagonals, on a concrete foot. */
export function latticeColumn(
  v: Vox,
  x0: number,
  y0: number,
  size: number,
  depth: number,
  height: number,
): void {
  const y1 = y0 + depth - 1;
  for (const x of [x0, x0 + size - 1])
    for (const y of [y0, y1]) v.box(x, y, 0, x + 1, y + 1, height, STEEL);
  for (let z = 0; z < height; z++) {
    const k = z % 8;
    if (k === 0) v.box(x0, y0, z, x0 + size, y1 + 1, z + 1, STEEL_DARK);
    const d = Math.min(size - 1, k < size ? k : 7 - k);
    if (d >= 0) v.set(x0 + d, y0, z, STEEL_DARK).set(x0 + d, y1, z, STEEL_DARK);
  }
  v.box(x0, y0, 0, x0 + size, y1 + 1, 2, FOOT);
}

/** A horizontal truss along x from z0 to z1: two chords, zig-zag bracing on both faces, a frame every 1.5 m. */
export function trussBeam(
  v: Vox,
  x0: number,
  x1: number,
  y0: number,
  depth: number,
  z0: number,
  z1: number,
): void {
  const y1 = y0 + depth;
  v.box(x0, y0, z0, x1, y1, z0 + 1, STEEL);
  v.box(x0, y0, z1 - 1, x1, y1, z1, STEEL);
  for (let x = x0; x < x1; x++) {
    const k = (x - x0) % 12;
    const z = z0 + 1 + (k < 6 ? k : 11 - k);
    if (z < z1 - 1) v.set(x, y0, z, STEEL_DARK).set(x, y1 - 1, z, STEEL_DARK);
    if (k === 0) v.box(x, y0, z0, x + 1, y1, z1, STEEL_DARK);
  }
}
