import { clamp } from '@/core/math';
import type { Neighbour } from './traffic';

/** Centre-to-centre distance across the track that two cars keep when side by side, metres. */
export const SIDE_GAP = 2.9;
/** Extra air kept from a car alongside: both cars may be moving across at once and overshoot a little. */
const BESIDE_AIR = 0.4;

/** How far from the centre line a car may run on each side, metres (both positive). */
export interface Room {
  readonly left: number;
  readonly right: number;
}

export const within = (offset: number, room: Room): boolean =>
  offset >= -room.left && offset <= room.right;

/**
 * The side to pass a car on: one with room for a car beside it that no third car is using, preferring the
 * side this car is already leaning to, then the side with more room. 0 when neither side will do.
 * @param taken whether another car is in the way at that offset
 */
export function passSide(
  myOffset: number,
  targetOffset: number,
  room: Room,
  taken: (offset: number) => boolean = () => false,
): -1 | 0 | 1 {
  const fits = (side: number): boolean => {
    const at = targetOffset + side * SIDE_GAP;
    return within(at, room) && !taken(at);
  };
  const right = fits(1);
  const left = fits(-1);
  if (!right && !left) return 0;
  if (right && !left) return 1;
  if (left && !right) return -1;
  const lean = myOffset - targetOffset;
  if (Math.abs(lean) > 0.6) return lean > 0 ? 1 : -1;
  return targetOffset <= 0 ? 1 : -1;
}

/** Whether a car other than `except` runs within `lane` metres of `offset` between two gaps along the lap. */
export function laneTaken(
  around: readonly Neighbour[],
  except: number,
  offset: number,
  lane: number,
  from: number,
  to: number,
): boolean {
  return around.some(
    (n) =>
      n.car.id !== except && n.gap >= from && n.gap <= to && Math.abs(n.offset - offset) < lane,
  );
}

export interface LineInput {
  /** where the car is across the track now, metres right of the centre line */
  readonly current: number;
  /** the line it wants when nobody is in the way */
  readonly home: number;
  readonly room: Room;
  /** cars alongside or just behind, which this car must not move into */
  readonly beside: readonly Neighbour[];
  /** the car being passed and the side to pass it on */
  readonly pass: { readonly target: Neighbour; readonly side: -1 | 1 } | null;
}

/**
 * The line to steer for: the home line, or beside the car being passed, but never across a car that is
 * alongside: a car on the right caps how far right this one goes, and the other way round. Squeezed between
 * two, it takes the middle.
 */
export function chooseLine(input: LineInput): number {
  const { current, room } = input;
  let wanted = input.home;
  const pass = input.pass;
  if (pass) {
    // move over as far as it takes to clear the other car, and no further than needed
    const beside = pass.target.offset + pass.side * SIDE_GAP;
    wanted =
      pass.side > 0
        ? clamp(input.home, beside, Math.max(current, beside))
        : clamp(input.home, Math.min(current, beside), beside);
  }
  let lo = -room.left;
  let hi = room.right;
  for (const n of input.beside) {
    if (n.offset >= current) hi = Math.min(hi, n.offset - SIDE_GAP - BESIDE_AIR);
    else lo = Math.max(lo, n.offset + SIDE_GAP + BESIDE_AIR);
  }
  if (lo > hi) return clamp((lo + hi) / 2, -room.left, room.right);
  return clamp(wanted, lo, hi);
}
