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
