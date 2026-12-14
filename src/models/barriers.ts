import { shade, type Rgb } from '@/core/color';
import { hashf } from '@/core/rng';
import { fx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import type { Sponsor } from '@/brands/brands';
import { LOGO_SIZES, logoPixels } from '@/brands/logo';
import { printLogo } from './brands';

/**
 * Street-circuit barriers at full detail (16 voxels per metre). All pieces run along model x, are centred on
 * the model centre and are exactly as long as their length, so they tile end to end along the track. The
 * track side is +y.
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
/** 1.2 m on the 1/16 m grid */
export const ABSORBER_HEIGHT_M = fx(1.2) / 16;
export const ABSORBER_WIDTH_M = 0.75;
/** fence posts stand this far apart; a 2 m piece holds one */
export const FENCE_POST_PITCH_M = 2;
/** how far the top of the debris fence leans out over the track, metres */
export const FENCE_LEAN_M = 0.5;

const CONCRETE: Rgb = 0xcbc6b6;
const CONCRETE_JOINT: Rgb = 0x7d7a72;
const SLOT: Rgb = 0x2f2f33;
const STEEL: Rgb = 0x9aa1aa;
const STEEL_DARK: Rgb = 0x5f646c;
const MESH: Rgb = 0xb4b9c0;
const RED: Rgb = 0xd2332b;
const WHITE: Rgb = 0xefece3;
const BLUE: Rgb = 0x2456c9;
const STRAP: Rgb = 0x26262b;

export interface ConcreteBarrierOptions {
  /** piece length, a multiple of 2 m */
  lengthM?: number;
  /** add the debris fence on top */
  fence?: boolean;
  /** cover the track side and the top of the block with this sponsor's banner */
  banner?: Sponsor;
}

const LEAN = fx(FENCE_LEAN_M);

/**
 * Precast concrete block, 1 m high, with a wider foot on the back, fork-lift slots and a joint every 4 m.
 * With `fence` it carries a debris fence up to 3.5 m: a steel post every 2 m whose top leans over the track,
 * three cables and an open wire mesh. With `banner` the track face and the top of the block are one printed
 * banner, the name in the middle of every 4 m, as on the real circuit.
 */
export function buildConcreteBarrier(opts: ConcreteBarrierOptions = {}): Vox {
  const L = fx(opts.lengthM ?? BLOCK_LENGTH_M);
  const W = fx(BLOCK_WIDTH_M);
  const H = fx(BLOCK_HEIGHT_M);
  const fence = opts.fence ?? false;
  // room on both sides for the leaning fence top, so the block stays on the model centre
  const y0 = fence ? LEAN : 0;
  const v = new Vox(L, W + 2 * y0, fence ? fx(FENCE_TOP_M) : H);
  const unit = fx(BLOCK_LENGTH_M);
  v.box(0, y0, 0, L, y0 + W, H, (x, y, z) => {
    const m = x % unit;
    if (m === 0) return CONCRETE_JOINT;
    // fork-lift slots near both ends of a block
    if (z < 2 && ((m >= 8 && m < 16) || (m >= unit - 16 && m < unit - 8))) return SLOT;
    // a cast surface: faint blotches, a little darker towards the foot
    const blotch = hashf(x >> 2, (y >> 2) + (z >> 2) * 7, 8);
    return shade(CONCRETE, 0.93 + 0.07 * blotch + (z < 3 ? -0.05 : 0));
  });
  // the back steps in above the foot, the top edges are chamfered
  v.cut(0, y0, 4, L, y0 + 2, H);
  v.cut(0, y0 + 2, H - 1, L, y0 + 3, H);
  v.cut(0, y0 + W - 1, H - 1, L, y0 + W, H);
  // a small gap at every joint so the blocks read as separate pieces
  for (let x = 0; x < L; x += unit) v.cut(x, y0, H - 2, x + 1, y0 + W, H);
  if (opts.banner) banner(v, opts.banner, L, y0 + W, H);
  if (fence) debrisFence(v, L, y0 + 4, H);
  return v;
}

/**
 * Print a banner on the track face (the outer voxel layer) and over the top of a block: the sponsor's 36 x 14
 * banner logo in the middle of every 4 m, one voxel per logo pixel, so it fills the face from just above the
 * ground to just under the top edge. Field colour runs through, so pieces join without a seam.
 */
function banner(v: Vox, s: Sponsor, L: number, yFace: number, H: number): void {
  const unit = fx(BLOCK_LENGTH_M);
  // two voxels thick: a single layer can drop out of the squashed view
  const face = yFace - 1;
  v.box(0, face - 1, 1, L, yFace, H - 1, s.field, VoxKind.Flat);
  // the fabric runs over the top towards the fence, its far edge in the mark colour
  for (let y = face - 6; y < face; y++)
    for (let x = 0; x < L; x++) {
      const z = v.kindAt(x, y, H - 1) ? H - 1 : H - 2;
      if (v.kindAt(x, y, z)) v.set(x, y, z, y === face - 6 ? s.mark : s.field, VoxKind.Flat);
    }
  const logo = logoPixels(s, 'small');
  const pad = Math.floor((unit - LOGO_SIZES.small.width) / 2);
  // the logo's rows fill levels 1 .. H - 2: the face between the foot and the chamfer
  const zTop = Math.min(H - 2, logo.height);
  for (let x0 = 0; x0 + unit <= L; x0 += unit)
    printLogo(v, logo, { x: x0 + pad, y: face, zTop, inward: -1 });
}

/**
 * Post, cables and mesh on top of a block. A post stands at the start of every 2 m, so pieces tile. Posts
 * and cables are two voxels thick: a single layer can drop out of the picture at some view angles. The mesh
 * is one plane of wires 1/4 m apart, open enough to see the track through.
 */
function debrisFence(v: Vox, L: number, y: number, H: number): void {
  const top = v.sz;
  const bend = top - LEAN - 2;
  const yAt = (z: number): number => (z < bend ? y : y + (z - bend));
  const pitch = fx(FENCE_POST_PITCH_M);
  const cables = [H + 10, H + 22, bend - 1, top - 1];
  for (let x = 0; x < L; x++) {
    const m = x % pitch;
    const post = m < 2;
    for (let z = H; z < top; z++) {
      const yz = yAt(z);
      if (post) {
        const c = m === 0 ? STEEL_DARK : STEEL;
        v.set(x, yz, z, c).set(x, yz + 1, z, c);
      } else if (cables.includes(z)) {
        v.set(x, yz, z, STEEL, VoxKind.Flat).set(x, yz + 1, z, STEEL_DARK, VoxKind.Flat);
      } else if (m % 4 === 0 || (z - H) % 4 === 0) {
        v.set(x, yz, z, MESH, VoxKind.Flat).set(x, yz + 1, z, MESH, VoxKind.Flat);
      }
    }
  }
  // base plate of every post, bolted to the block
  for (let x = 0; x < L; x += pitch) v.box(x, y - 1, H, x + 3, y + 3, H + 1, STEEL_DARK);
}

/**
 * Plastic water-filled blocks for run-offs, alternately red and white, each 1 m long with a moulded groove,
 * a strap round the middle and a filler cap. `lengthM` must be a multiple of 2 m.
 */
export function buildPlasticBarrier(lengthM = 4): Vox {
  const L = fx(lengthM);
  const W = fx(PLASTIC_WIDTH_M);
  const H = fx(PLASTIC_HEIGHT_M);
  const unit = fx(PLASTIC_UNIT_M);
  const v = new Vox(L, W, H);
  for (let x0 = 0; x0 < L; x0 += unit) {
    const base = (x0 / unit) % 2 === 0 ? RED : WHITE;
    v.box(x0, 0, 0, x0 + unit, W, H, (x, _y, z) => {
      const u = x - x0;
      if (u === 0) return shade(base, 0.55);
      if (z === 7 || z === 8) return STRAP;
      // two moulded panels on each face
      return (u >= 3 && u <= 4) || (u >= unit - 5 && u <= unit - 4) ? shade(base, 0.82) : base;
    });
    // rounded shoulders and the dip in the middle of the top where the next block hooks on
    v.cut(x0, 0, H - 1, x0 + unit, 1, H).cut(x0, W - 1, H - 1, x0 + unit, W, H);
    v.cut(x0, 0, H - 1, x0 + 2, W, H).cut(x0 + unit - 2, 0, H - 1, x0 + unit, W, H);
    v.box(x0 + 7, 3, H - 1, x0 + 10, 7, H, shade(base, 0.7));
    v.cylinder(x0 + 8.5, W / 2, H - 1, H, 1.6, STRAP);
  }
  return v;
}

/**
 * Energy-absorbing foam blocks (a TecPro-style system, unbranded) for the end of escape roads and the outside
 * of fast corners: blocks 1.5 m long and 1.2 m high, red and blue in turn, with a white cover band, two
 * straps and lifting handles. `lengthM` is a multiple of 3 m.
 */
export function buildAbsorberBarrier(lengthM = 2 * ABSORBER_LENGTH_M): Vox {
  const L = fx(lengthM);
  const W = fx(ABSORBER_WIDTH_M);
  const H = fx(ABSORBER_HEIGHT_M);
  const unit = fx(ABSORBER_LENGTH_M);
  const v = new Vox(L, W, H);
  for (let x0 = 0; x0 < L; x0 += unit) {
    const base = (x0 / unit) % 2 === 0 ? RED : BLUE;
    v.box(x0, 0, 0, x0 + unit, W, H, (x, _y, z) => {
      const u = x - x0;
      if (u === 0) return shade(base, 0.5); // joint between two blocks
      if (z === 4 || z === H - 5) return STRAP;
      if (z >= 8 && z <= 10) return WHITE;
      // shallow vertical flutes on each face
      return u % 6 === 3 ? shade(base, 0.84) : base;
    });
    // rounded top edges and two handles let into the top
    v.cut(x0, 0, H - 1, x0 + unit, 1, H).cut(x0, W - 1, H - 1, x0 + unit, W, H);
    for (const u of [5, unit - 8]) v.box(x0 + u, 5, H - 1, x0 + u + 3, 7, H, STRAP);
  }
  return v;
}
