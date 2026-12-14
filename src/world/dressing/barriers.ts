import type { TrackWalls } from '../TrackWalls';
import type { Pt } from '../types';
import type { DressingContext } from './context';
import { BIG_CORNER_DEG, inLapRange, lapDistance, lapGap, previousMajor, walkPieces } from './lap';
import type { Opening } from './officials';
import { SIZE, TITLE_SPONSOR_INDEX, TITLE_SPONSOR_INDEX_B } from './types';

/** Length of one barrier block, metres. */
export const BARRIER_LENGTH = SIZE.block.length;
/** Half the opening in the left wall where the pit lane leaves or joins the track, metres. */
const PIT_MOUTH = 10;
/** Where TecPro stands in front of the wall, the concrete stands this much further out, metres. */
const TECPRO_SETBACK = SIZE.tecpro.depth + 0.05;
/** A corner that ends a straight at least this long has TecPro on the outside of its braking zone. */
const IMPACT_STRAIGHT = 150;
/** Fast corners (less turning than BIG_CORNER_DEG) with at least this radius get TecPro on the outside. */
const FAST_RADIUS = 60;

/** A stretch of one side of the lap with energy absorbers in front of the wall. */
export interface ImpactZone {
  readonly side: 1 | -1;
  readonly from: number;
  readonly to: number;
}

/**
 * Where a car that misses its braking point or runs wide hits the wall: the outside of every big corner at
 * the end of a straight, from a little before the turn-in to the apex, and the outside of the fast corners.
 */
export function impactZones(ctx: DressingContext): ImpactZone[] {
  const { track, corners } = ctx;
  const zones: ImpactZone[] = [];
  corners.forEach((c, k) => {
    const prev = previousMajor(corners, k);
    const run = prev ? lapGap(prev.to, c.from, track.length) : track.length;
    if (c.angle >= BIG_CORNER_DEG && run >= IMPACT_STRAIGHT)
      zones.push({ side: c.outside, from: c.from - 30, to: c.at + 10 });
    else if (c.angle >= 25 && c.angle < BIG_CORNER_DEG && c.radius >= FAST_RADIUS)
      zones.push({ side: c.outside, from: c.from, to: c.to });
  });
  return zones;
}

/**
 * Concrete blocks with a debris fence along both walls, the whole lap. Each block carries the banner of the
 * sponsor of its stretch; where a marshal post or a photographer stands the fence has an opening (a bare
 * block); in the impact zones TecPro stands on the wall line and the fenced blocks stand behind it. Where the
 * pit lane leaves or joins the track the left wall gives way to the lane.
 */
export function dressBarriers(
  ctx: DressingContext,
  walls: TrackWalls,
  openings: readonly Opening[],
  impacts: readonly ImpactZone[],
): void {
  const { track } = ctx;
  // the barrier follows the collision wall the whole way; it opens only where the pit lane leaves and joins
  const pit = ctx.pit;
  // walls built with the pit lane know where it passes through the left barrier; otherwise a gap at each end
  const mouth = (d: number): boolean =>
    walls.leftGaps.length > 0
      ? walls.leftOpenAt(d, track.length)
      : pit !== null &&
        (lapDistance(d, pit.entry, track.length) < PIT_MOUTH ||
          lapDistance(d, pit.exit, track.length) < PIT_MOUTH);
  const length = track.length;
  // along the pit wall (the left wall beside the pit lane) the banners are the title sponsor's
  const pitWall = (d: number): boolean =>
    pit !== null && inLapRange(d, pit.wallFrom, pit.wallTo, length);

  for (const side of [-1, 1] as const) {
    const line: readonly Pt[] = side < 0 ? walls.left : walls.right;
    // a block's front looks to the right of its direction: right for the left wall, turned round for the right
    const turn = side < 0 ? 0 : Math.PI;
    const zones = impacts.filter((z) => z.side === side);
    const gaps = openings.filter((o) => o.side === side);
    let hint: number | undefined;
    const lapAt = (x: number, y: number): number => {
      const at = track.locate(x, y, hint);
      hint = at.index;
      return at.d;
    };
    const inImpact = (d: number): boolean => zones.some((z) => inLapRange(d, z.from, z.to, length));
    // the title sponsor's name on the pit wall spans two blocks: they take turns, from the start of the wall
    let pitHalf = 0;

    walkBlocks(line, BARRIER_LENGTH, (x, y, a) => {
      const d = lapAt(x, y);
      if (side < 0 && mouth(d)) return;
      const angle = a + turn;
      if (inImpact(d)) {
        // outward = away from the track
        const ox = -Math.sin(a) * side * TECPRO_SETBACK;
        const oy = Math.cos(a) * side * TECPRO_SETBACK;
        ctx.add('adBarrier', x + ox, y + oy, angle, ctx.sponsors.at(d));
        ctx.space.occupied.add({
          x: x + ox,
          y: y + oy,
          angle: a,
          length: BARRIER_LENGTH,
          depth: SIZE.block.depth,
        });
        return;
      }
      if (gaps.some((g) => lapDistance(g.d, d, length) < BARRIER_LENGTH * 0.6)) {
        ctx.add('barrierOpen', x, y, angle, 0);
        pitHalf = 0;
      } else if (side < 0 && pitWall(d)) {
        ctx.add(
          'adBarrier',
          x,
          y,
          angle,
          pitHalf === 0 ? TITLE_SPONSOR_INDEX : TITLE_SPONSOR_INDEX_B,
        );
        pitHalf = 1 - pitHalf;
      } else {
        ctx.add('adBarrier', x, y, angle, ctx.sponsors.at(d));
        pitHalf = 0;
      }
    });

    hint = undefined;
    walkBlocks(line, SIZE.tecpro.length, (x, y, a) => {
      const d = lapAt(x, y);
      if (side < 0 && mouth(d)) return;
      if (inImpact(d)) ctx.add('tecpro', x, y, a + turn, ctx.sponsors.at(d));
    });
  }
}

const walkBlocks = (
  line: readonly Pt[],
  step: number,
  each: (x: number, y: number, a: number) => void,
): void => {
  walkPieces(line, step, true, each);
};
