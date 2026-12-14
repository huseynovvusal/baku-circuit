import { clamp } from '@/core/math';
import type { Neighbour } from './traffic';

/** Centre-to-centre distance across the track that two cars keep when side by side, metres. */
export const SIDE_GAP = 2.9;

/**
 * The side to pass a car on: the one with room for a car beside it, preferring the side this car is already
 * leaning to, then the side with more room. 0 when neither side has room.
 * @param limit how far from the centre line a car may run, metres
 */
export function passSide(myOffset: number, targetOffset: number, limit: number): -1 | 0 | 1 {
  const right = limit - targetOffset >= SIDE_GAP;
  const left = limit + targetOffset >= SIDE_GAP;
  if (!right && !left) return 0;
  if (right && !left) return 1;
  if (left && !right) return -1;
  const lean = myOffset - targetOffset;
  if (Math.abs(lean) > 0.6) return lean > 0 ? 1 : -1;
  return targetOffset <= 0 ? 1 : -1;
}

export interface LineInput {
  /** where the car is across the track now, metres right of the centre line */
  readonly current: number;
  /** the line it wants when nobody is in the way */
  readonly home: number;
  readonly limit: number;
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
  const { current, limit } = input;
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
  let lo = -limit;
  let hi = limit;
  for (const n of input.beside) {
    if (n.offset >= current) hi = Math.min(hi, n.offset - SIDE_GAP);
    else lo = Math.max(lo, n.offset + SIDE_GAP);
  }
  if (lo > hi) return clamp((lo + hi) / 2, -limit, limit);
  wanted = clamp(wanted, lo, hi);
  return wanted;
}
