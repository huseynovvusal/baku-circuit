import { shade, type Rgb } from '@/core/color';
import { hashf } from '@/core/rng';
import { fx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import type { Sponsor } from '@/brands/brands';
import { glyphOf, lineWidth } from '@/brands/glyphs';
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
/** The thin event-purple band between two wall boards, as on the Baku walls. */
export const BOARD_SEPARATOR: Rgb = 0x382c47;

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
 * ground to just under the top edge. Every 4 m is one board: a thin purple band (one voxel at each end, two
 * where blocks meet) parts it from the next, face and top alike.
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
  // the purple band at both ends of every board, over the face and the fabric on top
  for (let x = 0; x < L; x++) {
    const m = x % unit;
    if (m !== 0 && m !== unit - 1) continue;
    for (let y = face - 6; y <= face; y++)
      for (let z = 1; z < H; z++)
        if (v.kindAt(x, y, z) === VoxKind.Flat) v.set(x, y, z, BOARD_SEPARATOR, VoxKind.Flat);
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
function debrisFence(v: Vox, L: number, y: number, H: number, lean = LEAN): void {
  const top = v.sz;
  const bend = top - lean - 2;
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

/** The pit wall's printed top runs over two blocks: half 0 carries the start of the name, half 1 the rest. */
export const PIT_WALL_HALVES = 2;
/** Width of the pit wall, metres: wider than a plain block, so the name on its top can be read from above. */
export const PIT_WALL_WIDTH_M = 18 / 16;

/**
 * One 4 m block of the pit wall: a wide concrete wall whose top carries the title sponsor's name in big
 * letters, ink on the sponsor's field between two stripes of its mark colour, and a straight debris fence
 * on its back edge (it does not lean over the top, so it never covers the name). The track face carries the
 * banner as on every other block.
 *
 * The camera looks down on the wall from above and along the track, so a name on the face would show only
 * as a line: the top is what can be read. The letters run along the wall in the driving direction (+x),
 * their tops towards the pit lane (-y), so they read from the bottom of the screen up. Along the wall they
 * are stretched by 1 / 0.72 against the squashed view: one name is about 6 m long and spans two blocks,
 * `half` says which part of it this block prints.
 */
export function buildPitWall(s: Sponsor, half: number): Vox {
  const L = fx(BLOCK_LENGTH_M);
  const W = fx(BLOCK_WIDTH_M);
  const H = fx(BLOCK_HEIGHT_M);
  // same box and centre as a fenced block, so the track face stands on the same line
  const yFront = LEAN + W;
  const yBack = yFront - fx(PIT_WALL_WIDTH_M);
  const v = new Vox(L, W + 2 * LEAN, fx(FENCE_TOP_M));
  v.box(0, yBack, 0, L, yFront, H, (x, y, z) => {
    if (x === 0) return CONCRETE_JOINT;
    const blotch = hashf(x >> 2, (y >> 2) + (z >> 2) * 7, 8);
    return shade(CONCRETE, 0.93 + 0.07 * blotch + (z < 3 ? -0.05 : 0));
  });
  banner(v, s, L, yFront, H);
  printTopName(v, s, half, yBack + 2, yFront, H - 1);
  debrisFence(v, L, yBack, H, 0);
  return v;
}

/** Rows of the name across the wall top, voxels per glyph pixel. */
const TOP_ROW_VOX = 2;
/** Voxels per glyph column along the wall: TOP_ROW_VOX / 0.72, so the letters keep their shape on screen. */
const TOP_COL_VOX = 2.75;

/** The name on the top layer `z`, between y0 (the pit side) and y1 (the track face). */
function printTopName(v: Vox, s: Sponsor, half: number, y0: number, y1: number, z: number): void {
  const L = v.sx;
  const span = L * PIT_WALL_HALVES;
  const width = lineWidth(s.name, 'large');
  const col = Math.min(TOP_COL_VOX, (span - 16) / Math.max(1, width));
  const start = (span - width * col) / 2 - half * L;
  // field with a stripe of the mark colour on both long edges
  for (let y = y0; y < y1; y++)
    for (let x = 0; x < L; x++)
      v.set(x, y, z, y === y0 || y === y1 - 1 ? s.mark : s.field, VoxKind.Flat);
  const rows = 7;
  const top = y0 + Math.floor((y1 - y0 - rows * TOP_ROW_VOX) / 2);
  const paint = (c: number, y: number, thick: number): void => {
    const xa = Math.round(start + c * col);
    const xb = Math.round(start + (c + 1) * col);
    for (let x = Math.max(0, xa); x < Math.min(L, xb); x++)
      for (let k = 0; k < thick; k++) v.set(x, y + k, z, s.ink, VoxKind.Flat);
  };
  let c0 = 0;
  for (const ch of s.name) {
    const glyph = glyphOf(ch, 'large');
    if (glyph) {
      glyph.body.forEach((row, r) => {
        for (let c = 0; c < row.length; c++)
          if (row[c] === '#') paint(c0 + c, top + r * TOP_ROW_VOX, TOP_ROW_VOX);
      });
      // dots and breves in the stripe row just outside the body, one voxel thick
      const above = glyph.above ?? '';
      for (let c = 0; c < above.length; c++) if (above[c] === '#') paint(c0 + c, top - 1, 1);
      const below = glyph.below ?? '';
      for (let c = 0; c < below.length; c++)
        if (below[c] === '#') paint(c0 + c, top + rows * TOP_ROW_VOX, 1);
    }
    c0 += (glyph?.body[0]?.length ?? 3) + 1;
  }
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
