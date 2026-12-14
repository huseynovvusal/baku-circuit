import { wrapAt } from '@/core/array';
import type { CornerDir, Pt, TrackFile } from './types';

export interface Corner {
  number: number;
  /** distance from start line along the lap, metres */
  at: number;
  dir: CornerDir;
  angle: number;
}

/** A closed racing line, resampled at a fixed step. Index 0 is the start/finish line. */
export class Track {
  readonly step: number;
  readonly length: number;
  readonly corners: Corner[];

  constructor(
    readonly points: readonly Pt[],
    readonly streetNames: readonly string[],
    rawCorners: TrackFile['corners'],
    readonly pitLane: readonly Pt[],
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
  }

  static fromFile(f: TrackFile): Track {
    return new Track(f.pts, f.names, f.corners, f.pit);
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

  /** Point at a lap distance (wraps), linear interpolation. */
  pointAt(d: number): Pt {
    const n = this.points.length;
    const u = (((d % this.length) + this.length) % this.length) / this.step;
    const i = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const a = wrapAt(this.points, i);
    const b = wrapAt(this.points, i + 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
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
}
