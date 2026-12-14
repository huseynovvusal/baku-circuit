import { clamp } from '@/core/math';
import type { Track } from '@/world/track';
import { backToBack } from './barriers';
import type { SpeedProfile } from './SpeedProfile';

/** Width under which the drivers lift a little, metres (RaceDriver's NARROW_WIDTH). */
export const NARROW_WIDTH = 9;
/** Share of the corner speed kept where the outside barrier backs onto another stretch of the lap. */
export const BACK_TO_BACK_PACE = 0.95;
/** The tyre grip factor slows planned speeds fully below TOP - SPAN and not above TOP, m/s. */
export const GRIP_FADE_TOP = 90;
export const GRIP_FADE_SPAN = 20;
/** Bends sharper than this count for the back-to-back care, 1/m. */
const CARE_CURVE = 0.005;
/** A sample is classed wide or narrow without the width function only this far from NARROW_WIDTH, metres. */
const SURE_MARGIN = 1.5;
const SURE_PROBES = 8;

/** The width class of a sample: 0 = ask the width function, 1 = surely wide, 2 = surely narrow. */
export const WIDTH_ASK = 0;
export const WIDTH_WIDE = 1;
export const WIDTH_NARROW = 2;

/**
 * What every driver's corner-speed plan reads per track sample, worked out once per speed profile: the
 * curvature, the back-to-back care factor, the profile speed, the tyre fade ramp and whether the road is
 * surely wide or narrow there. Each value is the one the track and profile functions return for every lap
 * distance that rounds to the sample, so a plan built from the table is bit for bit the plan built from the
 * functions; it is only faster (the time skip runs hundreds of thousands of plans).
 */
export interface LineTable {
  readonly curve: Float64Array;
  readonly care: Float64Array;
  readonly plan: Float64Array;
  readonly ramp: Float64Array;
  readonly width: Uint8Array;
}

const cache = new WeakMap<SpeedProfile, LineTable>();

export function lineTable(track: Track, profile: SpeedProfile): LineTable {
  const known = cache.get(profile);
  if (known) return known;
  const n = track.points.length;
  const step = track.step;
  const barriers = backToBack(track);
  const curve = new Float64Array(n);
  const care = new Float64Array(n);
  const plan = new Float64Array(n);
  const ramp = new Float64Array(n);
  const width = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = i * step;
    const c = track.curvatureAt(d);
    curve[i] = c;
    const outside = c > 0 ? barriers.left[i] : barriers.right[i];
    care[i] = outside && Math.abs(c) > CARE_CURVE ? BACK_TO_BACK_PACE : 1;
    const v = profile.at(d);
    plan[i] = v;
    ramp[i] = clamp((GRIP_FADE_TOP - v) / GRIP_FADE_SPAN, 0, 1);
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k <= SURE_PROBES; k++) {
      const w = track.widthAt(d + (k / SURE_PROBES - 0.5) * step);
      lo = Math.min(lo, w);
      hi = Math.max(hi, w);
    }
    width[i] =
      lo >= NARROW_WIDTH + SURE_MARGIN
        ? WIDTH_WIDE
        : hi < NARROW_WIDTH - SURE_MARGIN
          ? WIDTH_NARROW
          : WIDTH_ASK;
  }
  const table = { curve, care, plan, ramp, width };
  cache.set(profile, table);
  return table;
}
