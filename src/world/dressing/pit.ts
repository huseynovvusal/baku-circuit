import { hashf } from '@/core/rng';
import { distanceToPolyline } from '../PolygonIndex';
import type { Track } from '../track';
import type { Building, WorldFile } from '../types';
import type { DressingContext } from './context';
import { PIT_LANE_HALF_WIDTH, type Rect } from './FreeSpace';
import { walkPieces } from './lap';
import { PitLane } from '../PitLane';
import { laneWallPieces } from '../TrackWalls';
import { SIZE } from './types';

/** Gap between the garage fronts and the edge of the pit lane, metres. */
const GARAGE_APRON = 1;
/** Gap between the back of the pit building and the first row of paddock tents, metres. */
const PADDOCK_GAP = 4;
/** A pit lane fence stands at least this far beyond the edge of the asphalt (behind the track wall), metres. */
const LANE_FENCE_CLEAR = 2.6;

/**
 * The start-line gantry, the pit building along the pit lane (garages open onto the lane), the paddock tents
 * behind it and the low walls along the parts of the pit lane that run apart from the track.
 */
export function dressPit(ctx: DressingContext): void {
  const { track, space } = ctx;
  // the start lights hang over the start line, facing the grid
  const p0 = track.pointAt(0);
  ctx.add('startLights', p0[0], p0[1], ctx.angleFor(0, 1, 'oncoming'));
  claimGantryLegs(ctx, 0);

  const pit = ctx.pit;
  const lane = track.pitLane;
  if (!pit || lane.length < 2) return;
  const half = PIT_LANE_HALF_WIDTH;
  const building = SIZE.pitBuilding;
  const tent = SIZE.tent;

  // garages: one 8 m bay after another along the pit wall stretch; the two bays either side of a team's box
  // are that team's garage (variant 1 + team), the rest carry the title sponsor (variant 0)
  const geo = new PitLane(track);
  let garage = 0;
  // the bays make one long building: they fade as one
  const block = ctx.newGroup();
  for (let s = 0; s + building.length <= geo.length; s += building.length) {
    const mid = s + building.length / 2;
    if (s < geo.limitFrom || s + building.length > geo.limitTo) continue;
    const [x, y] = geo.pointAt(mid);
    const a = geo.headingAt(mid);
    // left of the lane in the racing direction; the front (+y, right of the angle) looks onto the lane
    const nx = Math.sin(a);
    const ny = -Math.cos(a);
    const off = half + GARAGE_APRON + building.depth / 2;
    const r: Rect = { x: x + nx * off, y: y + ny * off, angle: a, ...dims(building) };
    const team = geo.boxes.find((b) => Math.abs(b.s - mid) < building.length);
    // a team garage stands even where the map is crowded: the boxes in front of it are where cars stop
    if (!space.claim(r, { roads: false }) && !team) continue;
    ctx.add('pitBuilding', r.x, r.y, a, team ? 1 + team.team : 0, block);
    garage++;
    // two rows of team tents behind, with a parasol here and there
    for (const row of [0, 1]) {
      const back = off + building.depth / 2 + PADDOCK_GAP + tent.depth / 2 + row * (tent.depth + 2);
      const h = hashf(garage, row, ctx.seed + 41);
      if (h < 0.25) continue;
      const kind = h < 0.4 ? 'parasol' : 'tent';
      const size = kind === 'tent' ? tent : SIZE.parasol;
      const t: Rect = { x: x + nx * back, y: y + ny * back, angle: a, ...dims(size) };
      if (space.claim(t, { roads: false })) ctx.add(kind, t.x, t.y, a, garage + row);
    }
  }

  // low fenced walls along the lane's own walls (TrackWalls.laneWallPieces): not in front of the garages, and
  // not where the lane wall stands right behind the track barrier (that barrier is the pit wall)
  for (const wall of laneWallPieces(track, geo)) {
    const side = wall.side;
    let near: number | undefined;
    walkPieces(wall.points, SIZE.block.length, false, (x, y, a) => {
      const nx = -Math.sin(a) * side;
      const ny = Math.cos(a) * side;
      const off = SIZE.block.depth / 2;
      const r: Rect = { x: x + nx * off, y: y + ny * off, angle: a, ...dims(SIZE.block) };
      const at = track.locate(r.x, r.y, near);
      near = at.index;
      if (Math.abs(at.offset) < track.widthAt(at.d) / 2 + LANE_FENCE_CLEAR) return;
      if (side < 0) {
        const s = geo.locate(x, y).s;
        if (s >= geo.limitFrom && s <= geo.limitTo) return;
      }
      if (!space.claim(r, { roads: false, pitLane: false })) return;
      // the front looks onto the lane
      ctx.add('fence', r.x, r.y, side > 0 ? a + Math.PI : a, 0);
    });
  }
}

/** The legs of a gantry over the track at lap distance d stand just outside the barriers. */
export function claimGantryLegs(ctx: DressingContext, d: number): boolean {
  const reach = SIZE.gantry.length / 2 - 0.5;
  const legs = ([1, -1] as const).map((side) => ctx.track.pointBeside(d, side * reach));
  for (const [x, y] of legs)
    if (ctx.space.inBuilding(x, y) || ctx.space.inWater(x, y)) return false;
  for (const [x, y] of legs) {
    const leg = { x, y, angle: ctx.track.headingAt(d), length: 1.2, depth: 1.2 };
    if (!ctx.space.onPitLane(x, y)) ctx.space.occupied.add(leg);
  }
  return true;
}

function dims(s: { length: number; depth: number }): { length: number; depth: number } {
  return { length: s.length, depth: s.depth };
}

/** Light structures the map may hold for the pit building itself. */
const PIT_STRUCTURE_KINDS = new Set(['carport', 'roof', 'garages', 'garage']);

/**
 * Map buildings that are the pit building: a long light structure (carport, roof, garages) right beside the
 * pit lane. The dressing puts its own pit garages there, so the building layer should not draw them.
 */
export function mappedPitBuildings(track: Track, world: WorldFile): Building[] {
  const lane = track.pitLane;
  if (lane.length < 2) return [];
  return world.buildings.filter((b) => {
    if (!PIT_STRUCTURE_KINDS.has(b.kind)) return false;
    let near = 0;
    let span = 0;
    for (const [x, y] of b.poly) {
      if (distanceToPolyline(x, y, lane) < PIT_LANE_HALF_WIDTH + 40) near++;
      for (const [u, v] of b.poly) span = Math.max(span, Math.hypot(u - x, v - y));
    }
    return span > 60 && near >= b.poly.length * 0.7;
  });
}
