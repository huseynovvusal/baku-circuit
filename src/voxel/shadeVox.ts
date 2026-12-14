import { shade } from '@/core/color';
import { hashf } from '@/core/rng';
import { Vox, VoxKind } from './Vox';

/**
 * The slices of a voxel volume laid side by side in one RGBA strip: ground slice on the left, top slice on the
 * right. Each slice has a one pixel transparent border so rotated slices do not bleed into their neighbours.
 */
export interface SliceStrip {
  /** slice width and height in pixels (volume size + 2) */
  readonly sw: number;
  readonly sh: number;
  /** number of slices */
  readonly n: number;
  /** RGBA, (sw * n) x sh */
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

export interface ShadeOptions {
  /** random brightness variation per voxel, 0..1 */
  grain?: number;
  /** skip the darkening of the lowest side voxels (for things that float) */
  noGroundShade?: boolean;
}

/** Light comes from the upper left of model space. */
const LIGHT_X = -0.55;
const LIGHT_Y = -0.83;

/** Light every visible voxel face and cut the volume into slices. Pure: no canvas involved. */
export function shadeVox(vox: Vox, opts: ShadeOptions = {}): SliceStrip {
  const { sx, sy } = vox;
  const n = Math.max(1, vox.filledHeight());
  const sw = sx + 2;
  const sh = sy + 2;
  const data = new Uint8ClampedArray(sw * n * sh * 4);
  const grain = opts.grain ?? 0;
  for (let z = 0; z < n; z++)
    for (let y = 0; y < sy; y++)
      for (let x = 0; x < sx; x++) {
        const kind = vox.kindAt(x, y, z);
        if (kind === VoxKind.Empty) continue;
        let c = vox.colourAt(x, y, z);
        if (kind !== VoxKind.Emissive)
          c = shade(c, faceLight(vox, x, y, z, kind, opts) * grainAt(x, y, z, grain));
        const p = ((y + 1) * sw * n + z * sw + x + 1) * 4;
        data[p] = (c >> 16) & 255;
        data[p + 1] = (c >> 8) & 255;
        data[p + 2] = c & 255;
        data[p + 3] = 255;
      }
  return { sw, sh, n, data };
}

function grainAt(x: number, y: number, z: number, grain: number): number {
  return grain > 0 ? 1 + (hashf(x, y, z * 31 + 5) - 0.5) * grain : 1;
}

function faceLight(
  vox: Vox,
  x: number,
  y: number,
  z: number,
  kind: VoxKind,
  opts: ShadeOptions,
): number {
  const open = (dx: number, dy: number, dz: number): boolean => !vox.kindAt(x + dx, y + dy, z + dz);
  const up = open(0, 0, 1);
  let nx = 0;
  let ny = 0;
  if (open(-1, 0, 0)) nx -= 1;
  if (open(1, 0, 0)) nx += 1;
  if (open(0, -1, 0)) ny -= 1;
  if (open(0, 1, 0)) ny += 1;
  const len = Math.hypot(nx, ny) || 1;
  const facing = (nx * LIGHT_X + ny * LIGHT_Y) / len;
  let f: number;
  if (up) {
    // contact shadow where something taller stands right next to this top face
    const rises = (dx: number, dy: number): boolean =>
      !open(dx, dy, 1) && (vox.stepShadow || !open(dx, dy, 2));
    const tall = rises(-1, 0) || rises(1, 0) || rises(0, -1) || rises(0, 1);
    f = tall ? 0.86 : 1;
    if (kind !== VoxKind.Flat && (nx !== 0 || ny !== 0)) f += 0.07 * facing;
  } else if (!vox.stepShadow && nx === 0 && ny === 0) {
    // buried voxel: in a stack it only shows as the one-pixel riser under a step, which belongs to the slope
    f = faceLight(vox, x, y, z + 1, vox.kindAt(x, y, z + 1), opts);
  } else if (kind === VoxKind.Flat) {
    f = 0.9;
  } else {
    f = 0.74 + 0.15 * facing;
  }
  if (!opts.noGroundShade && z < 2 && !up) f *= 0.9;
  return f;
}
