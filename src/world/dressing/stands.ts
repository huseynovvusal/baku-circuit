import { hashf } from '@/core/rng';
import type { DressingContext } from './context';
import type { Avoid } from './FreeSpace';
import { inLapRange } from './lap';
import { SIZE } from './types';

/** Corners with a grandstand on the outside, as on the real circuit. */
export const STAND_CORNERS: readonly number[] = [1, 2, 3, 7, 15, 16];
/** A stand needs this much open ground behind the barrier, metres (stand plus a walkway behind it). */
export const STAND_FREE_DEPTH = 12;
/** Walkway between the barrier and the front row, metres beyond the edge of the asphalt. */
const STAND_FRONT = 2.2;
/** Within this distance of the shore the track runs along the seafront boulevard, metres. */
const SEAFRONT_REACH = 350;
/** Along the seafront a group of stands every this many metres... */
const SEAFRONT_PERIOD = 420;
/** ...each this long. */
const SEAFRONT_GROUP = 110;
const SCAN_STEP = 2;

/** A stretch of one side of the lap where spectators are. */
export interface SpectatorZone {
  readonly side: 1 | -1;
  readonly from: number;
  readonly to: number;
  /** the main stand opposite the pits has a roof */
  readonly roofed: boolean;
  readonly name: string;
}

/**
 * Where the stands go: the start straight opposite the pits, the outside of the corners in STAND_CORNERS and
 * the side of the lap that looks onto the seafront boulevard.
 */
export function spectatorZones(ctx: DressingContext): SpectatorZone[] {
  const { track } = ctx;
  const zones: SpectatorZone[] = [];
  const pit = ctx.pit;
  if (pit) zones.push({ side: 1, from: pit.wallFrom, to: pit.wallTo, roofed: true, name: 'start' });
  for (const c of ctx.corners)
    if (STAND_CORNERS.includes(c.number))
      zones.push({
        side: c.outside,
        from: c.at - 110,
        to: c.at + 60,
        roofed: false,
        name: `T${String(c.number)}`,
      });
  // seafront: runs of the lap where one side is close to the shore
  for (const side of [1, -1] as const) {
    let start = -1;
    for (let d = 0; d <= track.length; d += 10) {
      const p = ctx.beside(d, side, 20);
      const other = ctx.beside(d, side === 1 ? -1 : 1, 20);
      const here = ctx.space.coastDistance(p[0], p[1]);
      const seaward =
        d < track.length &&
        here < SEAFRONT_REACH &&
        here < ctx.space.coastDistance(other[0], other[1]);
      if (seaward && start < 0) start = d;
      if (!seaward && start >= 0) {
        for (let g = start + 40; g + 60 <= d; g += SEAFRONT_PERIOD)
          zones.push({
            side,
            from: g,
            to: Math.min(d, g + SEAFRONT_GROUP),
            roofed: false,
            name: 'seafront',
          });
        start = -1;
      }
    }
  }
  return zones;
}

/**
 * Grandstands of 20 m modules end to end wherever the open ground behind the barrier is deep enough, packed
 * crowd stands of 8 m in the gaps, a big screen on the other side of the track opposite every group of stands.
 */
export function dressStands(ctx: DressingContext, zones: readonly SpectatorZone[]): void {
  for (const z of zones) {
    // a corner with only closed side streets behind it gets its stand on the street (as the Azneft stand on
    // its square): the corners are where the spectators are
    if (standRun(ctx, z, {}) === 0 && z.name.startsWith('T')) standRun(ctx, z, { roads: false });
  }
}

/** Stands along one zone; returns the number of modules placed. */
function standRun(ctx: DressingContext, z: SpectatorZone, avoid: Avoid): number {
  const { track } = ctx;
  {
    const len = track.wrap(z.to - z.from);
    let groupFrom = -1;
    let groupTo = -1;
    let modules = 0;
    // the modules of one group of stands fade together (render/PropLayer.ts)
    let group = ctx.newGroup();
    const closeGroup = (): void => {
      if (groupFrom >= 0 && groupTo - groupFrom >= 30)
        placeScreen(ctx, (groupFrom + groupTo) / 2, -z.side as 1 | -1);
      if (groupFrom >= 0) group = ctx.newGroup();
      groupFrom = -1;
    };
    for (let s = 0; s <= len;) {
      const d = track.wrap(z.from + s);
      const placed = tryStand(ctx, d, z.side, z.roofed, modules, avoid, group);
      if (placed > 0) {
        if (groupFrom < 0) groupFrom = z.from + s;
        groupTo = z.from + s + placed;
        modules++;
        s += placed;
      } else {
        if (groupFrom >= 0 && z.from + s - groupTo > 24) closeGroup();
        s += SCAN_STEP;
      }
    }
    closeGroup();
    return modules;
  }
}

/** Try a stand whose near end is at lap distance d; returns the length it takes along the lap, or 0. */
function tryStand(
  ctx: DressingContext,
  d: number,
  side: 1 | -1,
  roofed: boolean,
  k: number,
  avoid: Avoid,
  group: number,
): number {
  for (const [kind, size] of [
    [roofed && k % 3 !== 2 ? 'grandstandRoof' : 'grandstand', SIZE.grandstand],
    ['crowdStand', SIZE.crowdStand],
  ] as const) {
    const mid = d + size.length / 2;
    // the free ground must reach STAND_FREE_DEPTH behind the walkway, whatever the model's own depth
    const depth = Math.max(STAND_FREE_DEPTH, size.depth);
    const probe = ctx.beside(mid, side, STAND_FRONT + depth / 2);
    const angle = ctx.angleFor(mid, side, 'track');
    const rect = { x: probe[0], y: probe[1], angle, length: size.length, depth };
    if (!ctx.space.rectFree(rect, avoid)) continue;
    // a curve makes the far corners of a straight stand cut into the barrier: check the ends again
    const centre = ctx.beside(mid, side, STAND_FRONT + size.depth / 2);
    const footprint = { x: centre[0], y: centre[1], angle, length: size.length, depth: size.depth };
    ctx.space.occupied.add(footprint);
    ctx.space.occupied.add(rect);
    ctx.add(kind, centre[0], centre[1], angle, k, group);
    return size.length + 0.4;
  }
  return 0;
}

function placeScreen(ctx: DressingContext, d: number, side: 1 | -1): void {
  for (let k = 0; k <= 12; k++) {
    const shift = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 6;
    for (const beyond of [2.6, 6, 10])
      if (
        ctx.tryBeside('bigScreen', d + shift, side, beyond, SIZE.bigScreen, 'track', 0, {
          roads: false,
        })
      )
        return;
  }
}

/**
 * Standing spectators in groups right behind the fence, in the spectator zones where no stand fits and along
 * the edge of the parks the lap runs past.
 */
export function dressCrowd(ctx: DressingContext, zones: readonly SpectatorZone[]): void {
  const { track, space } = ctx;
  const step = SIZE.crowd.length + 0.3;
  const beyond = 1.35 + SIZE.crowd.depth / 2;
  for (const side of [1, -1] as const)
    for (let d = 0; d < track.length; d += step) {
      const zone = zones.some((z) => z.side === side && inLapRange(d, z.from, z.to, track.length));
      const behind = ctx.beside(d, side, 4);
      const park = space.inPark(behind[0], behind[1]);
      if (!zone && !park) continue;
      const h = hashf(Math.round(d), side, ctx.seed + 61);
      if (h > (zone ? 0.85 : 0.45)) continue;
      ctx.tryBeside('crowd', d, side, beyond, SIZE.crowd, 'track', Math.floor(h * 1000), {
        roads: false,
      });
    }
}
