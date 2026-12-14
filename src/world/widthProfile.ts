import { clamp, smoothstep } from '@/core/math';
import { DEFAULT_TRACK_WIDTH, type WidthProfile } from './track';

export interface NarrowZone {
  /** lap distances where the narrow part starts and ends, metres */
  from: number;
  to: number;
  width: number;
  /** metres over which the width changes at each end */
  ramp: number;
}

/** A constant width with narrower zones that blend in and out smoothly. */
export function widthWithNarrowZones(
  zones: readonly NarrowZone[],
  base = DEFAULT_TRACK_WIDTH,
): WidthProfile {
  return (d) => {
    let w = base;
    for (const z of zones) {
      const inside = Math.min(
        clamp((d - z.from) / z.ramp + 1, 0, 1),
        clamp((z.to - d) / z.ramp + 1, 0, 1),
      );
      w = Math.min(w, base + (z.width - base) * smoothstep(inside));
    }
    return w;
  };
}

/** Width measured at evenly spaced samples around the lap (sample 0 at the start line), linear in between. */
export function widthFromSamples(
  samples: readonly number[],
  lapLength: number,
  fallback = DEFAULT_TRACK_WIDTH,
): WidthProfile {
  const n = samples.length;
  if (n === 0) return () => fallback;
  const step = lapLength / n;
  return (d) => {
    const u = (((d / step) % n) + n) % n;
    const i = Math.floor(u) % n;
    const a = samples[i] ?? fallback;
    const b = samples[(i + 1) % n] ?? fallback;
    return a + (b - a) * (u - Math.floor(u));
  };
}
