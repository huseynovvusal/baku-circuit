import { mix, shade, type Rgb } from '@/core/color';
import { clamp } from '@/core/math';
import { hash3, hashf, vnoise } from '@/core/rng';

/** A colour for every voxel position. */
export type VoxelPaint = (x: number, y: number, z: number) => Rgb;

/** A colour and how often it is picked. */
export type Weighted = readonly [colour: Rgb, weight: number];

/** Weighted random colour per voxel, stable for a given seed. */
export function speck(colours: readonly Weighted[], seed: number): VoxelPaint {
  let total = 0;
  for (const [, w] of colours) total += w;
  const fallback = colours[0]?.[0] ?? 0;
  return (x, y, z) => {
    let r = hashf(x * 7 + z * 3, y * 5 - z, seed) * total;
    for (const [c, w] of colours) {
      r -= w;
      if (r <= 0) return c;
    }
    return fallback;
  };
}

/** Foliage: mostly the middle green, some dark, a few light leaves. */
export function leaves(dark: Rgb, mid: Rgb, light: Rgb, seed: number): VoxelPaint {
  return speck(
    [
      [dark, 3],
      [mid, 5],
      [light, 2],
    ],
    seed,
  );
}

export interface Masonry {
  /** height of a course of stone, voxels */
  readonly course: number;
  /** length of a block, voxels */
  readonly block: number;
  readonly seed: number;
}

/**
 * Brightness of a dressed-stone face at (u along the face, z up): every block has its own tone, the bed and
 * head joints are a little darker, and alternate courses are shifted by half a block.
 */
export function masonryTone(u: number, z: number, m: Masonry): number {
  const course = Math.floor(z / m.course);
  const shift = (course & 1) * (m.block >> 1) + (hash3(course, 7, m.seed) % 3);
  const along = Math.floor(u) + shift;
  const block = Math.floor(along / m.block);
  const tone = 0.93 + 0.14 * hashf(block, course, m.seed);
  const joint = z % m.course === 0 || along - block * m.block === 0;
  return joint ? tone * 0.9 : tone;
}

/** Weathered limestone: block tones plus large darker stains. `u` runs along the wall face. */
export function limestone(base: Rgb, stain: Rgb, m: Masonry): (u: number, z: number) => Rgb {
  return (u, z) => {
    const patch = vnoise(u / 22, z / 24, m.seed + 11);
    const c = patch > 0.55 ? mix(base, stain, (patch - 0.55) * 0.9) : base;
    return shade(c, masonryTone(u, z, m));
  };
}

/** the voxel shader's light: from the upper left of model space */
export const LIGHT = { x: -0.55, y: -0.83 } as const;

export interface Lump {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * Make a rounded mass (a tree crown, a tent roof) read as a solid: brighter where it faces the light and the
 * sky, darker underneath and on the far side. The voxel shader alone lights all top faces the same.
 */
export function sunlit(paint: VoxelPaint, lump: Lump, strength = 0.3): VoxelPaint {
  return (x, y, z) => {
    const side = ((x - lump.x) * LIGHT.x + (y - lump.y) * LIGHT.y) / lump.radius;
    const up = (z - lump.z) / lump.radius;
    return shade(paint(x, y, z), 1 + strength * clamp(0.55 * side + 0.75 * up, -1, 1));
  };
}
