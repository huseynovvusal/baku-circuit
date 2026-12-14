import { clamp } from '@/core/math';
import type { Track } from '@/world/track';

/**
 * Straight Mode, the 2026 active aero: on marked straights every car may open its front and rear wing flaps
 * for less drag (no gap condition); the flaps close as soon as the driver brakes, steers hard or the zone ends.
 * The zones come from the track's own curvature: long runs without a real bend. Deterministic.
 */

/** A Straight Mode zone, lap metres. `to` may be smaller than `from` when the zone runs through the line. */
export interface AeroZone {
  readonly from: number;
  readonly to: number;
}

/** Drag left with the flaps fully open, share of the normal drag (game number, tuned for top speed). */
export const STRAIGHT_DRAG = 0.5;
/** Flaps open or close in about this long, seconds. */
const FLAP_TIME = 0.3;
/** Above this steering the flaps close: the car is cornering, not on a straight. */
const STEER_CLOSE = 0.35;

export interface ZoneOptions {
  /** a sample bends less than this to count as straight, 1/m (about 140 m radius: flat-out kinks still count) */
  readonly maxCurvature: number;
  /** shortest straight that gets a zone, metres */
  readonly minLength: number;
  /** the zone opens this far after the bend before it, metres */
  readonly startAfter: number;
  /** the zone closes this far before the bend after it (about where braking starts), metres */
  readonly endBefore: number;
}

export const ZONE_OPTIONS: ZoneOptions = {
  maxCurvature: 0.007,
  minLength: 500,
  startAfter: 20,
  endBefore: 100,
};

/** Straight Mode zones of a lap, in lap order from the line. */
export function findStraightZones(track: Track, o: ZoneOptions = ZONE_OPTIONS): AeroZone[] {
  const n = track.curvature.length;
  const straight = (i: number): boolean =>
    Math.abs(track.curvature[((i % n) + n) % n] ?? 0) < o.maxCurvature;
  // start from a bend so no run is cut in two by the line
  let first = -1;
  for (let i = 0; i < n; i++)
    if (!straight(i)) {
      first = i;
      break;
    }
  if (first < 0) return [];
  const zones: AeroZone[] = [];
  let i = first;
  while (i < first + n) {
    if (!straight(i)) {
      i++;
      continue;
    }
    const start = i;
    while (i < first + n && straight(i)) i++;
    const length = (i - start) * track.step;
    if (length >= o.minLength) {
      zones.push({
        from: track.wrap(start * track.step + o.startAfter),
        to: track.wrap(i * track.step - o.endBefore),
      });
    }
  }
  return zones.sort((a, b) => a.from - b.from);
}

/** Whether a lap distance lies inside a zone. */
export function inZone(zone: AeroZone, d: number): boolean {
  return zone.from <= zone.to ? d >= zone.from && d < zone.to : d >= zone.from || d < zone.to;
}

/** Whether a lap distance lies in any of the zones. */
export function inAnyZone(zones: readonly AeroZone[], d: number): boolean {
  for (const z of zones) if (inZone(z, d)) return true;
  return false;
}

/** Flap state of one car. */
export class FlapState {
  /** the flaps are commanded open */
  open = false;
  /** how far open they are, 0..1 */
  flap = 0;
}

/**
 * One tick of the flaps: open in a zone under power, closed by the brake, a big steering angle (the car's
 * smoothed steering, so a keyboard tap does not close them) or the zone's end. Once closed in a zone they stay
 * closed until the driver is back on the throttle without braking.
 */
export function stepFlaps(
  f: FlapState,
  zone: boolean,
  pedals: { readonly throttle: number; readonly brake: number },
  steer: number,
  dt: number,
): void {
  const close = !zone || pedals.brake > 0 || Math.abs(steer) > STEER_CLOSE;
  if (close) f.open = false;
  else if (pedals.throttle > 0.5) f.open = true;
  f.flap = clamp(f.flap + (f.open ? dt : -dt) / FLAP_TIME, 0, 1);
}

/** Drag multiplier for a flap opening. */
export function flapDragFactor(flap: number): number {
  return 1 - (1 - STRAIGHT_DRAG) * clamp(flap, 0, 1);
}
