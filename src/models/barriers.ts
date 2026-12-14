import { shade, type Rgb } from '@/core/color';
import { hashf } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import type { Brand } from './brands';
import { textWidth, writeText } from './pixelFont';

/**
 * Street-circuit barriers. All pieces run along model x, are centred on the model centre and are exactly as
 * long as their length, so they tile end to end along the track. The track side is +y.
 */

export const BLOCK_LENGTH_M = 4;
export const BLOCK_HEIGHT_M = 1;
export const BLOCK_WIDTH_M = 0.625;
export const FENCE_TOP_M = 3.5;
export const PLASTIC_HEIGHT_M = 1;
export const PLASTIC_WIDTH_M = 0.625;
/** one plastic block; a piece always holds an even number so red and white keep alternating */
export const PLASTIC_UNIT_M = 1;
export const ABSORBER_LENGTH_M = 1.5;
export const ABSORBER_HEIGHT_M = 1.25;
export const ABSORBER_WIDTH_M = 0.625;

const CONCRETE: Rgb = 0xb9b8b0;
const CONCRETE_DARK: Rgb = 0x8f8e88;
const SLOT: Rgb = 0x2f2f33;
const STEEL: Rgb = 0x8e949c;
const STEEL_DARK: Rgb = 0x6b7078;
const MESH: Rgb = 0x9aa0a8;
const RED: Rgb = 0xd2332b;
const WHITE: Rgb = 0xefece3;
const STRAP: Rgb = 0x2b2b30;

export interface ConcreteBarrierOptions {
  /** piece length, a multiple of 2 m */
  lengthM?: number;
  /** add the debris fence on top */
  fence?: boolean;
  /** cover the track side of the block with an advertising banner */
  banner?: Brand;
}

/**
 * Precast concrete block, 1 m high, with fork-lift slots at the foot and a joint every 4 m. With `fence` it
 * carries a debris fence up to 3.5 m: a steel post every 4 m that leans over the track at the top, three
 * rails and a thin mesh drawn as scattered dots so the track can be seen through it. With `banner` the track
 * face of the block is one continuous printed banner, as on a real street circuit.
 */
export function buildConcreteBarrier(opts: ConcreteBarrierOptions = {}): Vox {
  const L = vx(opts.lengthM ?? BLOCK_LENGTH_M);
  const W = vx(BLOCK_WIDTH_M);
  const H = vx(BLOCK_HEIGHT_M);
  const fence = opts.fence ?? false;
  // room on both sides for the fence top, so the block stays on the model centre
  const y0 = fence ? FENCE_LEAN : 0;
  const v = new Vox(L, W + 2 * y0, fence ? vx(FENCE_TOP_M) : H);
  const unit = vx(BLOCK_LENGTH_M);
  v.box(0, y0, 0, L, y0 + W, H, (x, y, z) => {
    const m = x % unit;
    if (m === 0) return CONCRETE_DARK;
    if (z === 0 && ((m >= 6 && m < 10) || (m >= unit - 10 && m < unit - 6))) return SLOT;
    return shade(CONCRETE, 0.95 + 0.09 * hashf(x >> 1, y + z, 8));
  });
  // the top is narrower than the foot
  v.cut(0, y0, 3, L, y0 + 1, H);
  if (opts.banner) banner(v, opts.banner, L, y0 + W, H);
  else v.cut(0, y0 + W - 1, 3, L, y0 + W, H);
  if (fence) debrisFence(v, L, y0 + (W >> 1), H);
  return v;
}

/**
 * Print a banner on the track face of a block (the two outer voxel layers below the top). The name sits in
 * the middle of every 4 m, the stripes run through, so pieces join without a seam.
 */
function banner(v: Vox, brand: Brand, L: number, yFace: number, H: number): void {
  const unit = vx(BLOCK_LENGTH_M);
  const top = H - 1;
  v.box(
    0,
    yFace - 2,
    0,
    L,
    yFace,
    top,
    (_x, _y, z) => (z === 0 || z === top - 1 ? brand.stripe : brand.field),
    VoxKind.Flat,
  );
  const pad = Math.floor((unit - textWidth(brand.text)) / 2);
  for (let x0 = 0; x0 + unit <= L; x0 += unit)
    for (const y of [yFace - 2, yFace - 1])
      writeText(v, brand.text, brand.ink, { x: x0 + pad, y, zTop: top - 2 });
}

/** how far the fence top leans over the track, voxels */
const FENCE_LEAN = 4;
const POST_PITCH = vx(4);

/**
 * Post, rails and mesh on top of a block. A post stands at the start of every 4 m, so pieces tile. Post and
 * rails are two voxels thick: a single layer drops out of the picture at some view angles.
 */
function debrisFence(v: Vox, L: number, y: number, H: number): void {
  const top = v.sz;
  const bend = top - FENCE_LEAN;
  const yAt = (z: number): number => (z < bend ? y : y + (z - bend) + 1);
  const put = (x: number, z: number, c: Rgb): void => {
    v.set(x, yAt(z), z, c, VoxKind.Flat).set(x, yAt(z) + 1, z, c, VoxKind.Flat);
  };
  const rails = [H + 6, H + 13, top - 1];
  for (let x = 0; x < L; x++) {
    const post = x % POST_PITCH < 2;
    for (let z = H; z < top; z++) {
      if (post) put(x, z, z % 6 === 0 ? STEEL_DARK : STEEL);
      else if (rails.includes(z)) put(x, z, STEEL);
      // diamond mesh, one voxel in eight and a single layer
      else if ((x + z) % 4 === 0 && (x - z + 400) % 4 === 0)
        v.set(x, yAt(z) + 1, z, MESH, VoxKind.Flat);
    }
  }
}

/**
 * Plastic water-filled blocks for run-offs, alternately red and white, each 1 m long with a strap round the
 * middle. `lengthM` must be a multiple of 2 m.
 */
export function buildPlasticBarrier(lengthM = 4): Vox {
  const L = vx(lengthM);
  const W = vx(PLASTIC_WIDTH_M);
  const H = vx(PLASTIC_HEIGHT_M);
  const unit = vx(PLASTIC_UNIT_M);
  const v = new Vox(L, W, H);
  for (let x0 = 0; x0 < L; x0 += unit) {
    const base = (x0 / unit) % 2 === 0 ? RED : WHITE;
    v.box(x0, 0, 0, x0 + unit, W, H, base);
    // rounded shoulders, a moulded groove on each face and the filler cap
    for (const x of [x0, x0 + unit - 1]) v.cut(x, 0, H - 1, x + 1, W, H);
    v.cut(x0, 0, H - 1, x0 + unit, 1, H).cut(x0, W - 1, H - 1, x0 + unit, W, H);
    v.box(x0 + 3, 0, 2, x0 + 5, W, H - 2, shade(base, 0.82));
    v.box(x0, 0, 4, x0 + unit, W, 5, STRAP);
    v.box(x0 + 3, 2, H - 1, x0 + 5, 3, H, STRAP);
    // the gap between two blocks
    v.box(x0, 0, 0, x0 + 1, W, H - 1, shade(base, 0.6));
  }
  return v;
}

/**
 * Energy-absorbing foam blocks as used at the end of escape roads and on the outside of fast corners: tall
 * red blocks 1.5 m long, every second one white, held together by two straps. `lengthM` is a multiple of 3 m.
 */
export function buildAbsorberBarrier(lengthM = 2 * ABSORBER_LENGTH_M): Vox {
  const L = vx(lengthM);
  const W = vx(ABSORBER_WIDTH_M);
  const H = vx(ABSORBER_HEIGHT_M);
  const unit = vx(ABSORBER_LENGTH_M);
  const v = new Vox(L, W, H);
  for (let x0 = 0; x0 < L; x0 += unit) {
    const base = (x0 / unit) % 2 === 0 ? RED : WHITE;
    v.box(x0, 0, 0, x0 + unit, W, H, (x, _y, z) => {
      if (x === x0) return shade(base, 0.55); // joint between two blocks
      if (z === 3 || z === H - 3) return STRAP;
      // three shallow vertical flutes on each face
      return (x - x0) % 4 === 2 ? shade(base, 0.84) : base;
    });
    v.cut(x0, 0, H - 1, x0 + 1, W, H);
    // lifting handles on top
    v.box(x0 + 4, 2, H - 1, x0 + unit - 3, 3, H, STRAP);
  }
  return v;
}
