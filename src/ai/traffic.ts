import type { Car } from '@/sim/Car';
import type { Track } from '@/world/track';

/** Another car as one driver sees it: along the lap and across the track from its own position. */
export interface Neighbour {
  readonly car: Car;
  /** lap metres from this car's centre to the other's, positive = ahead */
  readonly gap: number;
  /** the other car's metres right of the centre line */
  readonly offset: number;
  readonly speed: number;
}

/** Every other car within `behind` metres back and `ahead` metres up the road, nearest first along the lap. */
export function neighbours(
  track: Track,
  me: Car,
  cars: readonly Car[],
  behind: number,
  ahead: number,
): Neighbour[] {
  const out: Neighbour[] = [];
  const half = track.length / 2;
  for (const car of cars) {
    if (car === me) continue;
    let gap = track.wrap(car.lapDistance - me.lapDistance);
    if (gap > half) gap -= track.length;
    if (gap < -behind || gap > ahead) continue;
    out.push({ car, gap, offset: car.trackOffset, speed: car.speed });
  }
  // ties broken by id so the result never depends on the input order
  return out.sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap) || a.car.id - b.car.id);
}

/** Cars overlap along the lap when their centres are closer than this, plus a little air, metres. */
export function overlapping(n: Neighbour, length: number, air: number): boolean {
  return n.gap > -(length + air) && n.gap < length + air;
}

/**
 * The car to follow: the nearest one ahead whose lane (within `lane` metres across) touches either where
 * this car is or where it is heading.
 */
export function carToFollow(
  around: readonly Neighbour[],
  offsets: readonly number[],
  lane: number,
): Neighbour | null {
  let best: Neighbour | null = null;
  for (const n of around) {
    if (n.gap <= 0) continue;
    if (!offsets.some((o) => Math.abs(n.offset - o) < lane)) continue;
    if (!best || n.gap < best.gap) best = n;
  }
  return best;
}
