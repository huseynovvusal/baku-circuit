import { wrapAt } from '@/core/array';
import { angDiff, mod } from '@/core/math';
import type { CornerDir, Pt, TrackFile } from './types';

export interface Corner {
  number: number;
  /** distance from start line along the lap, metres */
  at: number;
  dir: CornerDir;
  angle: number;
}

/** Where a world position sits relative to the lap. */
export interface TrackPosition {
  /** distance along the lap, metres */
  d: number;
  /** metres to the right of the centre line (negative = left), looking in the racing direction */
  offset: number;
  /** nearest sample index */
  index: number;
}

/** Track width in metres as a function of lap distance. */
export type WidthProfile = (d: number) => number;

export const DEFAULT_TRACK_WIDTH = 12;

/** A closed centre line, resampled at a fixed step. Index 0 is the start/finish line. */
export class Track {
  readonly step: number;
  readonly length: number;
  readonly corners: Corner[];
  /** direction of travel at every sample, radians (x east, y south) */
  readonly headings: Float64Array;
  /** signed curvature at every sample, 1/m, positive = turning right on screen */
  readonly curvature: Float64Array;

  constructor(
    readonly points: readonly Pt[],
    readonly streetNames: readonly string[],
    rawCorners: TrackFile['corners'],
    readonly pitLane: readonly Pt[],
    private readonly widthProfile: WidthProfile = () => DEFAULT_TRACK_WIDTH,
  ) {
    if (points.length < 3) throw new Error('Track needs at least 3 points');
    this.length = Track.measure(points);
    this.step = this.length / points.length;
    this.corners = rawCorners.map(([i, dir, angle], k) => ({
      number: k + 1,
      at: i * this.step,
      dir,
      angle,
    }));
    const n = points.length;
    this.headings = new Float64Array(n);
    this.curvature = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = wrapAt(points, i - 1);
      const b = wrapAt(points, i + 1);
      this.headings[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    for (let i = 0; i < n; i++) {
      const turn = angDiff(this.headings[(i + 1) % n] ?? 0, this.headings[(i + n - 1) % n] ?? 0);
      this.curvature[i] = turn / (2 * this.step);
    }
  }

  static fromFile(f: TrackFile, widthProfile?: WidthProfile): Track {
    return new Track(f.pts, f.names, f.corners, f.pit, widthProfile);
  }

  /** Closed polyline length in metres. */
  static measure(points: readonly Pt[]): number {
    let len = 0;
    for (let i = 0; i < points.length; i++) {
      const a = wrapAt(points, i);
      const b = wrapAt(points, i + 1);
      len += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return len;
  }

  /** Lap distance wrapped into [0, length). */
  wrap(d: number): number {
    return mod(d, this.length);
  }

  /** Point at a lap distance (wraps), linear interpolation. */
  pointAt(d: number): Pt {
    const n = this.points.length;
    const u = this.wrap(d) / this.step;
    const i = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const a = wrapAt(this.points, i);
    const b = wrapAt(this.points, i + 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  /** Direction of travel at a lap distance, radians. */
  headingAt(d: number): number {
    return this.headings[this.indexAt(d)] ?? 0;
  }

  curvatureAt(d: number): number {
    return this.curvature[this.indexAt(d)] ?? 0;
  }

  /** Track width at a lap distance, metres. */
  widthAt(d: number): number {
    return this.widthProfile(this.wrap(d));
  }

  /** A point `offset` metres to the right of the centre line (negative = left). */
  pointBeside(d: number, offset: number): Pt {
    const [x, y] = this.pointAt(d);
    const h = this.headingAt(d);
    return [x - Math.sin(h) * offset, y + Math.cos(h) * offset];
  }

  /**
   * Project a world position onto the lap. With a hint (the last known sample index) only the samples around it
   * are searched, which is fast and keeps a car on its own carriageway where the lap passes itself closely.
   */
  locate(x: number, y: number, hint?: number): TrackPosition {
    const n = this.points.length;
    let best = -1;
    let bestD2 = Infinity;
    const scan = (from: number, to: number): void => {
      for (let k = from; k <= to; k++) {
        const i = mod(k, n);
        const p = wrapAt(this.points, i);
        const d2 = (p[0] - x) ** 2 + (p[1] - y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    };
    if (hint !== undefined) scan(hint - 12, hint + 12);
    if (best < 0 || bestD2 > 40 * 40) scan(0, n - 1);
    const p = wrapAt(this.points, best);
    const h = this.headings[best] ?? 0;
    const dx = x - p[0];
    const dy = y - p[1];
    const along = dx * Math.cos(h) + dy * Math.sin(h);
    return {
      d: this.wrap(best * this.step + along),
      offset: -dx * Math.sin(h) + dy * Math.cos(h),
      index: best,
    };
  }

  /** Signed area on a y-down plane: negative means anticlockwise as seen on screen. */
  signedArea(): number {
    let s = 0;
    const p = this.points;
    for (let i = 0; i < p.length; i++) {
      const a = wrapAt(p, i);
      const b = wrapAt(p, i + 1);
      s += a[0] * b[1] - b[0] * a[1];
    }
    return s / 2;
  }

  private indexAt(d: number): number {
    return Math.round(this.wrap(d) / this.step) % this.points.length;
  }
}
