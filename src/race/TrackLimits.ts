import { cornerSpans, lapDelta } from '@/world/ground/corners';
import {
  DEFAULT_RUNOFF_CORNERS,
  EDGE_IN,
  EDGE_W,
  RUNOFF_INSET,
  runoffInset,
  runoffZone,
} from '@/world/ground/trackPaint';
import type { Track } from '@/world/track';

/** Half the car's track width out to the outside of a tyre, metres (as KerbMap). */
export const WHEEL_OUT = 1.0;
/** A zone counts only where the painted run-off has moved the edge line in at least this far, metres. */
const ZONE_INSET = RUNOFF_INSET * 0.5;

/** A corner where the white line is the track edge and the car can cross it onto painted run-off. */
export interface LimitsZone {
  /** 'T1' */
  readonly name: string;
  /** side of the run-off: -1 left, +1 right, looking in the racing direction */
  readonly side: -1 | 1;
  /** lap metres, `from` < `to`; may run past either end of the lap */
  readonly from: number;
  readonly to: number;
}

/** What answers "is this car beyond the track edge here?": TrackLimits, or a stand-in in tests. */
export interface LimitsCheck {
  /** Name of the marked corner where all four wheels are beyond the white line, else null. */
  check(lapDistance: number, offset: number): string | null;
}

/**
 * Track limits at the marked corners: the ones with painted run-off on the outside (T1, T3, T15, T16 in Baku).
 * Everywhere else a barrier stands 0.6 m beyond the asphalt, so a car cannot leave the track there. The white
 * line is the edge: a car is off when the inner face of every tyre is past its outer edge, which with the car
 * straight means its centre is more than WHEEL_OUT beyond the line. Pure: the same position gives the same
 * answer on every machine.
 */
export class TrackLimits implements LimitsCheck {
  constructor(
    readonly zones: readonly LimitsZone[],
    /** distance from the centre line to the outer edge of the white line on side k, metres */
    private readonly lineEdge: (d: number, k: -1 | 1) => number,
    private readonly lapLength: number,
  ) {}

  /** The marked corners of a track, from the same corner data the ground painter uses. */
  static forTrack(
    track: Track,
    runoffCorners: readonly number[] = DEFAULT_RUNOFF_CORNERS,
  ): TrackLimits {
    const spans = cornerSpans(track);
    const runoffs = spans.filter((c) => c.angle >= 40 && runoffCorners.includes(c.number));
    const inset = runoffInset(runoffs, track.length);
    const zones = runoffs.map((c): LimitsZone => {
      const z = runoffZone(c);
      return { name: `T${String(c.number)}`, side: -c.side as -1 | 1, from: z.from, to: z.to };
    });
    const lineEdge = (d: number, k: -1 | 1): number => {
      const i = inset(d, k);
      // where the run-off has not moved the line in yet there is no run-off to cross onto
      if (i < ZONE_INSET) return Infinity;
      return track.widthAt(d) / 2 - i - EDGE_IN + EDGE_W / 2;
    };
    return new TrackLimits(zones, lineEdge, track.length);
  }

  check(lapDistance: number, offset: number): string | null {
    for (const z of this.zones) {
      const mid = (z.from + z.to) / 2;
      const u = mid + lapDelta(mid, lapDistance, this.lapLength);
      if (u < z.from || u > z.to) continue;
      if (z.side * offset - WHEEL_OUT > this.lineEdge(lapDistance, z.side)) return z.name;
    }
    return null;
  }
}
