import { shade, type Rgb } from '@/core/color';
import { TAU } from '@/core/math';
import { hashf } from '@/core/rng';
import { M_PER_VOX, vx } from '@/core/units';
import { Vox, VoxKind } from '@/voxel/Vox';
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
/** brightness of the four levels of one rib, upwards: rib, its lit top edge, flush course, flush course in shade */
const RIB_TONES = [1, 1.1, 0.9, 0.76] as const;
/** the roof deck; the parapet stands above it */
const ROOF = HEIGHT - vx(0.75);
/** only the outer skin is built, nothing inside can be seen */
const SKIN = 3;
const MARGIN = 2;

interface Edge {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

/** Buttress outline, voxels from the cylinder centre: the two points on the cylinder and the two at the tip. */
const SIDE_A: Edge = { from: [60, 25.8], to: [141.6, 54.6] };
const SIDE_B: Edge = { from: [64, -19.8], to: [146.4, 31.4] };
/** round end of the buttress */
const TIP = { x: 132.4, y: 37.5, r: 13 } as const;
const AXIS = { x: 0.899, y: 0.438 } as const;

const CX = RADIUS + MARGIN;
const CY = RADIUS + MARGIN;
const SX = CX + Math.ceil(TIP.x + TIP.r) + MARGIN;
const SY = 2 * CY;

const STONE: Rgb = 0xb9ad94;
const STAIN: Rgb = 0x877b69;
const DARK: Rgb = 0x2a2521;
const ROOF_DECK: Rgb = 0xa1978a;
const HATCH: Rgb = 0x6f675b;

/** same light as the voxel shader: from the upper left of model space */
const LIGHT = { x: -0.55, y: -0.83 } as const;

/** Where the cylinder centre stands in OSM, world metres (x east, y south). */
const CENTRE_WORLD = { x: -490.7, y: 315.47 } as const;

export const MAIDEN_TOWER = {
  /** world position (metres) the model centre, i.e. the sprite anchor, must be drawn at, with model angle 0 */
  anchor: {
    x: CENTRE_WORLD.x + (SX / 2 - CX) * M_PER_VOX,
    y: CENTRE_WORLD.y + (SY / 2 - CY) * M_PER_VOX,
  },
  /** centre of the cylinder relative to the model centre, metres, model axes */
  cylinderOffset: { x: (CX - SX / 2) * M_PER_VOX, y: (CY - SY / 2) * M_PER_VOX },
  radius: RADIUS * M_PER_VOX,
  height: HEIGHT * M_PER_VOX,
} as const;

/** Signed distance of a point from the line through a directed edge, voxels (positive towards +y of it). */
function sideOf(edge: Edge, px: number, py: number): number {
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

/**
 * How much light a wall face at this point gets, from its true direction. The voxel shader only knows eight
 * directions, which puts vertical stripes on a big round wall, so the tower is lit here instead.
 */
function wallLight(px: number, py: number, grow: number): number {
  let nx = 0;
  let ny = 0;
  for (let k = 0; k < 16; k++) {
    const dx = Math.cos((k / 16) * TAU);
    const dy = Math.sin((k / 16) * TAU);
    if (inPlan(px + dx * 3.5, py + dy * 3.5, grow)) continue;
    nx += dx;
    ny += dy;
  }
  const len = Math.hypot(nx, ny) || 1;
  return 0.78 + 0.2 * ((nx * LIGHT.x + ny * LIGHT.y) / len);
}

/** One horizontal cut through the tower. */
interface Section {
  /** cell indices (x + SX * y) of the outer skin */
  readonly skin: Uint32Array;
  /** all cells inside the plan */
  readonly solid: Uint8Array;
  /** light on the wall face, for skin cells */
  readonly light: Float32Array;
}

function section(grow: number): Section {
  const skin: number[] = [];
  const solid = new Uint8Array(SX * SY);
  const light = new Float32Array(SX * SY);
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      const px = x + 0.5 - CX;
      const py = y + 0.5 - CY;
      if (!inPlan(px, py, grow)) continue;
      const i = x + SX * y;
      solid[i] = 1;
      if (inPlan(px, py, grow - SKIN)) continue;
      skin.push(i);
      light[i] = wallLight(px, py, grow);
    }
  return { skin: Uint32Array.from(skin), solid, light };
}

/** Per cell: the distance along the wall face (so stone blocks follow the curve) and the compass angle. */
interface FaceMap {
  readonly along: Float32Array;
  /** angle round the cylinder, radians, 0 = east, growing towards south; -1 off the cylinder */
  readonly azimuth: Float32Array;
}

function faceMap(): FaceMap {
  const along = new Float32Array(SX * SY);
  const azimuth = new Float32Array(SX * SY).fill(-1);
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      const px = x + 0.5 - CX;
      const py = y + 0.5 - CY;
      const i = x + SX * y;
      if (Math.hypot(px, py) <= RADIUS + 2) {
        const a = (Math.atan2(py, px) + TAU) % TAU;
        azimuth[i] = a;
        along[i] = a * RADIUS;
      } else along[i] = px * AXIS.x + py * AXIS.y + 1000;
    }
  return { along, azimuth };
}

interface Opening {
  /** angle round the cylinder, as in FaceMap */
  readonly at: number;
  readonly z0: number;
  readonly z1: number;
  /** half width along the wall, voxels */
  readonly half: number;
  readonly arched: boolean;
}

/** The door at ground level on the south-west side and the slit windows that climb with the stair. */
function openings(): Opening[] {
  const list: Opening[] = [{ at: TAU * 0.36, z0: 0, z1: vx(2.4), half: 5, arched: true }];
  for (let i = 0; i < 7; i++) {
    const z0 = vx(4.2) + i * vx(3.4);
    const big = i === 3;
    list.push({
      at: TAU * (0.12 + i * 0.07),
      z0,
      z1: z0 + (big ? 9 : 6),
      half: big ? 2 : 1,
      arched: false,
    });
  }
  return list;
}

function inOpening(o: Opening, azimuth: number, z: number): boolean {
  if (z < o.z0 || z >= o.z1 || azimuth < 0) return false;
  const d = Math.abs(((azimuth - o.at + TAU * 1.5) % TAU) - Math.PI) * RADIUS;
  const arch = o.arched && z >= o.z1 - 3 ? o.z1 - z - 4 : 0;
  return d <= o.half + arch;
}

export function buildMaidenTower(): Vox {
  const v = new Vox(SX, SY, HEIGHT);
  const flush = section(0);
  const proud = section(1);
  const face = faceMap();
  const stone = limestone(STONE, STAIN, { course: 3, block: 8, seed: 41 });
  const holes = openings();

  for (let z = 0; z < ROOF; z++) {
    const ribLevel = z >= RIB_FROM ? (z - RIB_FROM) % RIB_TONES.length : -1;
    const cut = ribLevel === 0 || ribLevel === 1 ? proud : flush;
    // the smooth lower courses are darker with age
    const tone = RIB_TONES[ribLevel] ?? 0.9;
    const open = holes.filter((o) => z >= o.z0 && z < o.z1);
    for (const i of cut.skin) {
      const azimuth = face.azimuth[i] ?? -1;
      const dark = open.some((o) => inOpening(o, azimuth, z));
      const c = dark ? DARK : shade(stone(face.along[i] ?? 0, z), tone * (cut.light[i] ?? 1));
      v.set(i % SX, Math.floor(i / SX), z, c, VoxKind.Flat);
    }
  }
  roof(v, flush, face, stone);
  return v;
}

/** Roof deck over the whole plan, a parapet round the cylinder, the stair hatch and the capped light well. */
function roof(v: Vox, plan: Section, face: FaceMap, stone: (u: number, z: number) => Rgb): void {
  for (let y = 0; y < SY; y++)
    for (let x = 0; x < SX; x++) {
      const i = x + SX * y;
      if (!plan.solid[i]) continue;
      const tone = 0.95 + 0.09 * hashf(x >> 2, y >> 2, 9);
      if (!v.kindAt(x, y, ROOF - 1)) v.set(x, y, ROOF - 1, shade(ROOF_DECK, tone));
      v.set(x, y, ROOF, shade(ROOF_DECK, tone));
      const px = x + 0.5 - CX;
      const py = y + 0.5 - CY;
      const r = Math.hypot(px, py);
      if (r > RADIUS || r < RADIUS - 4) continue;
      // the outer half of the parapet is lit from outside, the inner half from the roof side
      const out = r > RADIUS - 2 ? 1 : -1;
      const light = 0.78 + (0.2 * out * (px * LIGHT.x + py * LIGHT.y)) / r;
      for (let z = ROOF; z < HEIGHT; z++) {
        const c = stone(face.along[i] ?? 0, z);
        v.set(x, y, z, z === HEIGHT - 1 ? c : shade(c, light), VoxKind.Flat);
      }
    }
  v.cylinder(CX, CY, ROOF + 1, ROOF + 3, 9, HATCH);
  v.cylinder(CX, CY, ROOF + 3, ROOF + 4, 6, DARK);
  v.box(CX - 34, CY - 10, ROOF + 1, CX - 20, CY + 6, ROOF + 9, shade(STONE, 0.95));
  v.box(CX - 20, CY - 6, ROOF + 1, CX - 19, CY + 2, ROOF + 7, DARK);
}
