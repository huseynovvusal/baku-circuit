import { shade, type Rgb } from '@/core/color';
import { TAU } from '@/core/math';
import { hashf } from '@/core/rng';
import { M_PER_PX, vx } from '@/core/units';
import { Vox } from '@/voxel/Vox';
import { limestone } from './paint';

/**
 * Qız qalası (Maiden Tower), Baku. A limestone cylinder 16.5 m across and 29.5 m high with a long solid
 * buttress, so the plan looks like the figure 9. The lower third is smooth masonry, above it flush and
 * protruding courses alternate (the ribs). Flat roof, low parapet, slit windows that climb with the stair.
 *
 * Model angle 0 matches the world axes (x east, y south). The plan follows OSM way 299418016: the buttress
 * leaves the east side and runs east-south-east. The volume is kept tight around the plan, so the model centre
 * (the sprite anchor) is not the centre of the cylinder: see MAIDEN_TOWER.
 */

const RADIUS = vx(8.25);
const HEIGHT = vx(29.5);
/** the ribs start a third of the way up */
const RIB_FROM = vx(9.75);
/** a protruding and a flush course together */
const RIB_PITCH = 4;
/** the roof deck; the parapet stands above it */
const ROOF = HEIGHT - vx(0.75);
/** only the outer skin is built, nothing inside can be seen */
const SKIN = 5;
const MARGIN = 2;

/** Buttress outline, voxels from the cylinder centre: the two points on the cylinder and the two at the tip. */
const SIDE_A = { from: [60, 25.8], to: [141.6, 54.6] } as const;
const SIDE_B = { from: [64, -19.8], to: [146.4, 31.4] } as const;
/** round end of the buttress */
const TIP = { x: 132.4, y: 37.5, r: 13 } as const;
const AXIS = { x: 0.899, y: 0.438 } as const;

const CX = RADIUS + MARGIN;
const CY = RADIUS + MARGIN;
const SX = CX + Math.ceil(TIP.x + TIP.r) + MARGIN;
const SY = 2 * CY;

const STONE: Rgb = 0xb5a689;
const STAIN: Rgb = 0x86775f;
const DARK: Rgb = 0x2a2521;
const ROOF_DECK: Rgb = 0x9c917d;
const HATCH: Rgb = 0x6f675b;

/** Where the cylinder centre stood in OSM, world metres (x east, y south). */
const CENTRE_WORLD = { x: -490.7, y: 315.47 } as const;

export const MAIDEN_TOWER = {
  /** world position (metres) the model centre, i.e. the sprite anchor, must be drawn at, with model angle 0 */
  anchor: {
    x: CENTRE_WORLD.x + (SX / 2 - CX) * M_PER_PX,
    y: CENTRE_WORLD.y + (SY / 2 - CY) * M_PER_PX,
  },
  /** centre of the cylinder relative to the model centre, metres, model axes */
  cylinderOffset: { x: (CX - SX / 2) * M_PER_PX, y: (CY - SY / 2) * M_PER_PX },
  radius: RADIUS * M_PER_PX,
  height: HEIGHT * M_PER_PX,
} as const;

/** Signed distance of a point from the line through a directed edge, voxels (positive towards +y of it). */
function sideOf(
  edge: { readonly from: readonly [number, number]; readonly to: readonly [number, number] },
  px: number,
  py: number,
): number {
  const ex = edge.to[0] - edge.from[0];
  const ey = edge.to[1] - edge.from[1];
  return (ex * (py - edge.from[1]) - ey * (px - edge.from[0])) / Math.hypot(ex, ey);
}

/** Is a point (voxels from the cylinder centre) inside the plan grown outwards by `grow` voxels? */
function inPlan(px: number, py: number, grow: number): boolean {
  if (px * px + py * py <= (RADIUS + grow) * (RADIUS + grow)) return true;
  const along = px * AXIS.x + py * AXIS.y;
  const tipAlong = TIP.x * AXIS.x + TIP.y * AXIS.y;
  if (along > tipAlong) return Math.hypot(px - TIP.x, py - TIP.y) <= TIP.r + grow;
  return along > 0 && sideOf(SIDE_A, px, py) <= grow && sideOf(SIDE_B, px, py) >= -grow;
}

/** One horizontal cut through the tower: which cells belong to the skin, and which to the whole section. */
interface Section {
  readonly skin: Uint8Array;
  readonly solid: Uint8Array;
}

function section(grow: number): Section {
  const skin = new Uint8Array(SX * SY);
  const solid = new Uint8Array(SX * SY);
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      const px = x + 0.5 - CX;
      const py = y + 0.5 - CY;
      if (!inPlan(px, py, grow)) continue;
      solid[x + SX * y] = 1;
      if (!inPlan(px, py, grow - SKIN)) skin[x + SX * y] = 1;
    }
  return { skin, solid };
}

/** Distance along the wall face for every cell, so that stone blocks follow the curve. */
function faceCoordinate(): Float32Array {
  const u = new Float32Array(SX * SY);
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      const px = x + 0.5 - CX;
      const py = y + 0.5 - CY;
      const onCylinder = Math.hypot(px, py) <= RADIUS + 2;
      u[x + SX * y] = onCylinder
        ? (Math.atan2(py, px) + Math.PI) * RADIUS
        : px * AXIS.x + py * AXIS.y + 1000;
    }
  return u;
}

interface Opening {
  /** compass-like angle around the cylinder, radians, 0 = east, growing towards south */
  readonly at: number;
  readonly z0: number;
  readonly z1: number;
  /** half width along the wall, voxels */
  readonly half: number;
}

/** The door at ground level on the south-west side and the slit windows that spiral up with the stair. */
function openings(): Opening[] {
  const list: Opening[] = [{ at: TAU * 0.42, z0: 0, z1: vx(2.4), half: 5 }];
  for (let i = 0; i < 7; i++) {
    const z0 = vx(4.2) + i * vx(3.4);
    list.push({ at: TAU * (0.12 + i * 0.07), z0, z1: z0 + (i === 3 ? 9 : 6), half: i === 3 ? 2 : 1 });
  }
  return list;
}

function inOpening(o: Opening, px: number, py: number, z: number): boolean {
  if (z < o.z0 || z >= o.z1) return false;
  const d = Math.abs(((Math.atan2(py, px) - o.at + TAU * 1.5) % TAU) - Math.PI) * RADIUS;
  // the top of the door is an arch
  const arch = o.half > 3 && z >= o.z1 - 3 ? o.z1 - z - 1 : 99;
  return d <= Math.min(o.half, o.half - 3 + arch);
}

export function buildMaidenTower(): Vox {
  const v = new Vox(SX, SY, HEIGHT);
  const flush = section(0);
  const proud = section(1);
  const u = faceCoordinate();
  const stone = limestone(STONE, STAIN, { course: 3, block: 8, seed: 41 });
  const holes = openings();

  const wallColour = (x: number, y: number, z: number, rib: boolean, recess: boolean): Rgb => {
    const px = x + 0.5 - CX;
    const py = y + 0.5 - CY;
    if (px * px + py * py <= (RADIUS + 2) * (RADIUS + 2))
      for (const o of holes) if (inOpening(o, px, py, z)) return DARK;
    const face = u[x + SX * y] ?? 0;
    // rain streaks and soot make the lower courses darker
    const low = z < RIB_FROM ? 0.9 + 0.06 * hashf(Math.floor(face / 5), z >> 3, 5) : 1;
    return shade(stone(face, z), low * (rib ? 1.07 : recess ? 0.8 : 1));
  };

  for (let z = 0; z < ROOF; z++) {
    const ribbed = z >= RIB_FROM;
    const rib = ribbed && (z - RIB_FROM) % RIB_PITCH < 2;
    const mask = (rib ? proud : flush).skin;
    for (let y = 0; y < SY; y++)
      for (let x = 0; x < SX; x++)
        if (mask[x + SX * y]) v.set(x, y, z, wallColour(x, y, z, rib, ribbed && !rib));
  }
  roof(v, flush, u, stone);
  return v;
}

/** Roof deck over the whole plan, a parapet round the cylinder, the stair hatch and the capped light well. */
function roof(
  v: Vox,
  plan: Section,
  u: Float32Array,
  stone: (u: number, z: number) => Rgb,
): void {
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      if (!plan.solid[x + SX * y]) continue;
      const tone = 0.94 + 0.1 * hashf(x >> 2, y >> 2, 9);
      if (!v.kindAt(x, y, ROOF - 1)) v.set(x, y, ROOF - 1, shade(ROOF_DECK, tone));
      v.set(x, y, ROOF, shade(ROOF_DECK, tone));
      const r = Math.hypot(x + 0.5 - CX, y + 0.5 - CY);
      if (r > RADIUS || r < RADIUS - 4) continue;
      for (let z = ROOF; z < HEIGHT; z++) v.set(x, y, z, stone(u[x + SX * y] ?? 0, z));
    }
  v.cylinder(CX, CY, ROOF + 1, ROOF + 3, 9, HATCH);
  v.cylinder(CX, CY, ROOF + 3, ROOF + 4, 6, DARK);
  v.box(CX - 34, CY - 10, ROOF + 1, CX - 20, CY + 6, ROOF + 9, shade(STONE, 0.95));
  v.box(CX - 20, CY - 6, ROOF + 1, CX - 19, CY + 2, ROOF + 7, DARK);
}
