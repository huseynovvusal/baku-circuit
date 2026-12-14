import { shade, type Rgb } from '@/core/color';
import { hashf } from '@/core/rng';
import { vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
import { limestone } from './paint';

/**
 * İçərişəhər (Old City) fortress wall, Baku: pale limestone, about 3 m thick and 8 m to the wall walk, with a
 * crenellated parapet on the outer side and half-round bastion towers.
 *
 * Both pieces share one convention so a wall can be laid along a polyline: model x runs along the wall, the
 * model centre lies on the wall's centre line, and the outer face (the one with the battlements) looks towards
 * +y. Straight pieces are exactly as long as their length, so they tile end to end.
 */

export const WALL_THICKNESS_M = 3;
export const WALL_WALK_M = 8;
export const WALL_SEGMENT_M = 8;
/** length of wall line a bastion piece takes up */
export const BASTION_LENGTH_M = 10;
export const BASTION_RADIUS_M = 4.25;

const THICK = vx(WALL_THICKNESS_M);
const WALK = vx(WALL_WALK_M);
/** parapet: solid breast wall, then merlons with gaps (embrasures) between them */
const BREAST = 5;
const MERLON = 13;
const MERLON_PITCH = 16;
const MERLON_WIDTH = 10;
const PARAPET_THICK = 5;
/** the bastion stands this much higher than the wall walk */
const BASTION_RISE = vx(2);

const STONE: Rgb = 0xcbb88f;
const STAIN: Rgb = 0x9d8a68;
const WALK_STONE: Rgb = 0xb3a383;
const SLIT: Rgb = 0x3a3128;

const face = limestone(STONE, STAIN, { course: 3, block: 7, seed: 23 });

/** what the voxel shader gives the side of a flat voxel; faces lit here are divided by it */
const FLAT_LIGHT = 0.9;
/** the shader's light direction, from the upper left of model space */
const LIGHT = { x: -0.55, y: -0.83 } as const;

/**
 * Light on the bastion's face from its true direction (px, py from the centre of the half disc). The voxel
 * shader only knows eight directions and would put stripes on the round wall.
 */
function faceLight(px: number, py: number, radius: number): number {
  let nx = 0;
  let ny = -1;
  if (py > 0) {
    const r = Math.hypot(px, py) || 1;
    nx = px / r;
    ny = py / r;
  } else if (Math.abs(px) > radius - PARAPET_THICK - 0.5) {
    nx = Math.sign(px);
    ny = 0;
  }
  return 0.74 + 0.15 * (nx * LIGHT.x + ny * LIGHT.y);
}

/** Is this position along the parapet inside a merlon (true) or in the gap between two (false)? */
function inMerlon(along: number): boolean {
  const m = ((Math.floor(along) % MERLON_PITCH) + MERLON_PITCH) % MERLON_PITCH;
  return m >= 3 && m < 3 + MERLON_WIDTH;
}

/** Height of the parapet above the walk at a position along it. Merlon tops are rounded off at the corners. */
function parapetHeight(along: number): number {
  if (!inMerlon(along)) return BREAST;
  const m = ((Math.floor(along) % MERLON_PITCH) + MERLON_PITCH) % MERLON_PITCH;
  const edge = Math.min(m - 3, 2 + MERLON_WIDTH - m);
  return MERLON - (edge === 0 ? 2 : edge === 1 ? 1 : 0);
}

/** Every merlon has a narrow arrow slit in the middle. */
function inSlit(along: number, zAboveWalk: number): boolean {
  const m = ((Math.floor(along) % MERLON_PITCH) + MERLON_PITCH) % MERLON_PITCH;
  return (m === 7 || m === 8) && zAboveWalk >= BREAST + 1 && zAboveWalk < BREAST + 6;
}

/** A straight piece of wall. `lengthM` should be a multiple of 2 m so the battlements meet at the joints. */
export function buildCityWall(lengthM: number = WALL_SEGMENT_M): Vox {
  const L = vx(lengthM);
  const v = new Vox(L, THICK + 2, WALK + MERLON);
  const y0 = 1;
  const y1 = 1 + THICK;
  v.box(0, y0, 0, L, y1, WALK, (x, y, z) => face(x + (y === y0 ? 400 : 0), z));
  // the foot of the wall is a little thicker
  v.box(0, 0, 0, L, THICK + 2, vx(0.75), (x, _y, z) => shade(face(x + 200, z), 0.93));
  v.repaint((x, y, z, _c, top) =>
    top && z === WALK - 1 ? shade(WALK_STONE, 0.95 + 0.08 * hashf(x >> 2, y >> 2, 3)) : null,
  );
  for (let x = 0; x < L; x++) {
    const h = parapetHeight(x);
    for (let z = 0; z < h; z++)
      for (let y = y1 - PARAPET_THICK; y < y1; y++)
        v.set(x, y, WALK + z, inSlit(x, z) ? SLIT : face(x, WALK + z));
    // low kerb on the town side of the walk
    v.box(x, y0, WALK, x + 1, y0 + 2, WALK + 2, face(x + 400, WALK));
  }
  return v;
}

/**
 * A half-round bastion with a short stub of wall on both sides. The round side looks towards +y. The volume
 * is padded on the town side so the model centre stays on the wall's centre line.
 */
export function buildBastion(): Vox {
  const L = vx(BASTION_LENGTH_M);
  const R = vx(BASTION_RADIUS_M);
  const half = THICK / 2;
  const top = WALK + BASTION_RISE;
  const SY = 2 * (half + R + 1);
  const v = new Vox(L, SY, top + MERLON);
  const cx = L / 2;
  const cy = SY / 2;
  /** inside the D-shaped plan: the wall strip under the tower plus the half disc in front of it */
  const inTower = (x: number, y: number, shrink: number): boolean => {
    const px = x + 0.5 - cx;
    const py = y + 0.5 - (cy + half);
    if (py <= 0) return py >= -THICK + shrink && Math.abs(px) <= R - shrink;
    return px * px + py * py <= (R - shrink) * (R - shrink);
  };
  /** distance along the tower's face, so blocks and battlements follow the curve */
  const along = (x: number, y: number): number => {
    const px = x + 0.5 - cx;
    const py = y + 0.5 - (cy + half);
    if (py > 0) return Math.atan2(py, px) * R + 600;
    return Math.abs(px) > R - PARAPET_THICK - 0.5 ? py + 700 : px + 500;
  };

  // wall stubs, same section as the straight pieces
  const wall = buildCityWall(BASTION_LENGTH_M);
  for (let z = 0; z < wall.sz; z++)
    for (let y = 0; y < wall.sy; y++)
      for (let x = 0; x < L; x++)
        if (wall.kindAt(x, y, z)) v.set(x, cy - half - 1 + y, z, wall.colourAt(x, y, z));

  for (let y = 0; y < SY; y++)
    for (let x = 0; x < L; x++) {
      if (!inTower(x, y, 0)) continue;
      const u = along(x, y);
      const townSide = y + 0.5 < cy - half + PARAPET_THICK;
      const onParapet = !inTower(x, y, PARAPET_THICK);
      const columnTop = top + (onParapet ? (townSide ? BREAST : parapetHeight(u)) : 0);
      const lit = faceLight(x + 0.5 - cx, y + 0.5 - (cy + half), R) / FLAT_LIGHT;
      for (let z = 0; z < columnTop; z++) {
        const slit = z >= top && !townSide && inSlit(u, z - top);
        const c = slit ? SLIT : z === top - 1 && !onParapet ? WALK_STONE : face(u, z);
        v.set(x, y, z, z === columnTop - 1 ? c : shade(c, lit), VoxKind.Flat);
      }
    }
  return v;
}
