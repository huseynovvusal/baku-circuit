import { clamp, smoothstep } from '@/core/math';
import type { Car } from './Car';

/**
 * The tow: a car in the wake of another meets less air. The wake is a cone behind the car ahead, measured
 * in that car's own frame; how strong it is depends on the time gap (full within FULL_GAP seconds, gone at
 * MAX_GAP), on how far off the axis of the wake the follower is, and on speed (no wake to speak of when
 * slow). Pure arithmetic on car state, cars visited in id order: deterministic.
 */

/** Drag taken away at full wake, share of the car's drag. */
export const TOW_DRAG = 0.22;
/** Full wake up to this time gap, seconds. */
export const FULL_GAP = 0.3;
/** No wake beyond this time gap, seconds. */
export const MAX_GAP = 1.0;
/** Half width of the wake right behind the car, metres, and how much it widens per metre back. */
const CONE_HALF = 1.1;
const CONE_SPREAD = 0.035;
/** The wake builds up between these speeds of the car ahead, m/s. */
const WAKE_FROM = 20;
const WAKE_FULL = 45;
/** Cars further apart than this are not looked at, metres. */
const REACH = 110;

/**
 * Wake strength 0..1 that `leader` gives `follower`. Gap is measured from the leader's tail to the
 * follower's nose along the leader's heading, at the speed of the follower.
 */
export function wakeOf(leader: Car, follower: Car): number {
  return wakeAlong(leader, Math.cos(leader.heading), Math.sin(leader.heading), follower);
}

/** wakeOf with the leader's heading as cosine and sine, worked out once per leader. */
function wakeAlong(leader: Car, ca: number, sa: number, follower: Car): number {
  const dx = follower.x - leader.x;
  const dy = follower.y - leader.y;
  if (dx * dx + dy * dy > REACH * REACH) return 0;
  // behind the leader's centre along its heading, and across it
  const back = -(dx * ca + dy * sa);
  const across = -dx * sa + dy * ca;
  const gap = back - (leader.spec.length + follower.spec.length) / 2;
  if (gap < -0.5) return 0; // alongside or ahead: no tow
  const v = Math.max(follower.speed, 1);
  const time = Math.max(0, gap) / v;
  if (time >= MAX_GAP) return 0;
  const along = time <= FULL_GAP ? 1 : 1 - smoothstep((time - FULL_GAP) / (MAX_GAP - FULL_GAP));
  const half = CONE_HALF + CONE_SPREAD * Math.max(0, gap);
  const side = Math.abs(across) / half;
  if (side >= 1) return 0;
  // a car pointing the other way across the wake gets nothing from it
  const aligned = clamp(Math.cos(follower.heading - leader.heading) * 2 - 1, 0, 1);
  const speed = clamp((leader.speed - WAKE_FROM) / (WAKE_FULL - WAKE_FROM), 0, 1);
  return along * (1 - side * side) * aligned * speed;
}

/** Drag multiplier for a wake strength. */
export function towDragFactor(tow: number): number {
  return 1 - TOW_DRAG * clamp(tow, 0, 1);
}

/** Set every car's `tow` to the strongest wake it sits in. */
export function updateSlipstream(cars: readonly Car[]): void {
  for (const car of cars) car.tow = 0;
  for (const leader of cars) {
    // no wake to speak of behind a slow car
    if (leader.speed <= WAKE_FROM) continue;
    const ca = Math.cos(leader.heading);
    const sa = Math.sin(leader.heading);
    for (const follower of cars) {
      if (follower === leader) continue;
      const w = wakeAlong(leader, ca, sa, follower);
      if (w > follower.tow) follower.tow = w;
    }
  }
}
