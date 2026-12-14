import { shade, type Rgb } from '@/core/color';
import { hashf } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import { limestone } from '../paint';

/**
 * Qoşa Qala qapısı (the Double Gates) of the İçərişəhər wall, Baku: one bay of it. Two bays side by side make
 * the gate: a flat limestone front with a pointed arch through the wall, a row of small arched openings
 * above it and battlements with round-topped merlons.
 *
 * Same convention as the wall pieces (oldCityWall.ts): model x runs along the wall, the model centre lies on
 * the wall's centre line and the outer face looks towards +y. A bay is exactly GATE_BAY_M long, so bays and
 * wall pieces line up end to end. It is a little thicker and taller than the plain wall, so it reads as the
 * gate block.
 */

export const GATE_BAY_M = 8;
export const GATE_THICKNESS_M = 3.5;
export const GATE_HEIGHT_M = 10.75;

const L = vx(GATE_BAY_M);
const THICK = vx(GATE_THICKNESS_M);
/** the wall walk; the plain wall's is at 8 m */
const WALK = vx(9);
/** parapet: breast wall, then merlons with gaps */
const BREAST = 5;
const MERLON = vx(GATE_HEIGHT_M) - WALK;
const MERLON_PITCH = 16;
const MERLON_WIDTH = 10;
const PARAPET_THICK = 5;

/** the arch: springing line, half span and the radius of its two arcs (a pointed arch), voxels */
const SPRING = vx(4.25);
const HALF_SPAN = vx(1.875);
const ARC_R = vx(2.5);
/** frame of dressed stone round the arch on both faces */
const FRAME = 3;
/** the gallery of small arched openings above the arch */
const GALLERY_Z0 = vx(7.25);
const GALLERY_Z1 = vx(8.5);
const GALLERY_OPENINGS = 5;
const GALLERY_PITCH = 6;

const STONE: Rgb = 0xcbb88f;
const STAIN: Rgb = 0x9d8a68;
const DRESSED: Rgb = 0xd8c8a0;
const WALK_STONE: Rgb = 0xb3a383;
const DARK: Rgb = 0x2b241d;
const PASSAGE: Rgb = 0x6f6150;

const face = limestone(STONE, STAIN, { course: 3, block: 7, seed: 29 });

/** Height of the arch's top above the floor at a distance `dx` (voxels) from its centre line; 0 outside it. */
export function archTop(dx: number): number {
  const a = Math.abs(dx);
  if (a >= HALF_SPAN) return 0;
  // two arcs of radius ARC_R, centred on the springing line, each passing through the far side of the span
  const c = HALF_SPAN - ARC_R;
  return SPRING + Math.sqrt(ARC_R * ARC_R - (a - c) * (a - c));
}

function inMerlon(along: number): boolean {
  const m = ((Math.floor(along) % MERLON_PITCH) + MERLON_PITCH) % MERLON_PITCH;
  return m >= 3 && m < 3 + MERLON_WIDTH;
}

/** Merlon height at a position along the parapet: the tops are rounded, as on the Double Gates. */
function parapetHeight(along: number): number {
  if (!inMerlon(along)) return BREAST;
  const m = ((Math.floor(along) % MERLON_PITCH) + MERLON_PITCH) % MERLON_PITCH;
  const edge = Math.min(m - 3, 2 + MERLON_WIDTH - m);
  return MERLON - (edge === 0 ? 3 : edge === 1 ? 1 : 0);
}

/** One of the small arched openings of the gallery above the arch, at (x along, z up)? */
function inGallery(x: number, z: number): boolean {
  if (z < GALLERY_Z0 || z >= GALLERY_Z1) return false;
  const first = L / 2 - ((GALLERY_OPENINGS - 1) * GALLERY_PITCH) / 2;
  for (let i = 0; i < GALLERY_OPENINGS; i++) {
    const cx = first + i * GALLERY_PITCH;
    const dx = Math.abs(x + 0.5 - cx);
    // two voxels wide, the top voxel row narrower: a small round head
    const half = z >= GALLERY_Z1 - 2 ? 0.6 : 1.1;
    if (dx <= half) return true;
  }
  return false;
}

export function buildCityGate(): Vox {
  const y0 = 1;
  const y1 = y0 + THICK;
  const v = new Vox(L, THICK + 2, WALK + MERLON);
  const cx = L / 2;
  // the block, with its plinth
  v.box(0, y0, 0, L, y1, WALK, (x, y, z) => face(x + (y === y0 ? 300 : 0), z));
  v.box(0, 0, 0, L, THICK + 2, vx(0.75), (x, _y, z) => shade(face(x + 200, z), 0.93));
  // a band of dressed stone under the gallery and a frame round the arch, a little proud of the face
  for (let x = 0; x < L; x++) {
    const dx = x + 0.5 - cx;
    const top = archTop(Math.abs(dx) - FRAME);
    const inFrame = Math.abs(dx) < HALF_SPAN + FRAME && archTop(dx) === 0;
    for (let z = 0; z < WALK; z++) {
      const band = z === GALLERY_Z0 - 2 || z === GALLERY_Z1;
      const frame = (inFrame && z < SPRING) || (top > 0 && z < top + 1 && z >= archTop(dx));
      if (!band && !frame) continue;
      const c = shade(DRESSED, 0.96 + 0.06 * hashf(x >> 1, z >> 1, 5));
      v.set(x, 0, z, c);
      v.set(x, y1, z, c);
    }
  }
  // the passage through the wall: open, its sides and vault in shade
  for (let x = 0; x < L; x++) {
    const top = archTop(x + 0.5 - cx);
    if (top <= 0) continue;
    for (let z = 0; z < Math.ceil(top); z++) v.cut(x, 0, z, x + 1, THICK + 2, z + 1);
  }
  v.repaint((x, y, z, c) => {
    if (y === 0 || y === THICK + 1) return null;
    const dx = x + 0.5 - cx;
    const nearSide = Math.abs(dx) < HALF_SPAN + 1.5 && z < archTop(Math.abs(dx) - 1.5) + 1.5;
    return nearSide && z < SPRING + ARC_R + 2
      ? shade(PASSAGE, 0.85 + (0.15 * (c & 0xff)) / 255)
      : null;
  });
  // the gallery: dark openings in both faces
  for (let x = 0; x < L; x++)
    for (let z = GALLERY_Z0; z < GALLERY_Z1; z++)
      if (inGallery(x, z)) {
        v.set(x, y0, z, DARK, VoxKind.Flat);
        v.set(x, y0 + 1, z, DARK, VoxKind.Flat);
        v.set(x, y1 - 1, z, DARK, VoxKind.Flat);
        v.set(x, y1 - 2, z, DARK, VoxKind.Flat);
      }
  // wall walk, parapet on the outer side, a low kerb on the town side
  v.repaint((x, y, z, _c, top) =>
    top && z === WALK - 1 ? shade(WALK_STONE, 0.95 + 0.08 * hashf(x >> 2, y >> 2, 3)) : null,
  );
  for (let x = 0; x < L; x++) {
    const h = parapetHeight(x);
    for (let z = 0; z < h; z++)
      for (let y = y1 - PARAPET_THICK; y < y1; y++) v.set(x, y, WALK + z, face(x, WALK + z));
    v.box(x, y0, WALK, x + 1, y0 + 2, WALK + 2, face(x + 300, WALK));
  }
  return v;
}
