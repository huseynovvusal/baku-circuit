import type { Track } from './track';
import type { Pt } from './types';

/** A straight piece of barrier. The normal (nx, ny) points onto the track. */
export interface WallSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  nx: number;
  ny: number;
}

/** Barriers stand this far outside the edge of the asphalt, metres. */
export const BARRIER_SETBACK = 0.6;

/**
 * The barriers of a street circuit: one line on each side of the track, the whole way round.
 * Built once from the centre line and the width profile.
 */
export class TrackWalls {
  /** closed polylines, racing direction */
  readonly left: readonly Pt[];
  readonly right: readonly Pt[];
  readonly segments: readonly WallSegment[];

  constructor(track: Track) {
    this.left = TrackWalls.edge(track, -1);
    this.right = TrackWalls.edge(track, 1);
    this.segments = [
      ...TrackWalls.toSegments(this.left, 1),
      ...TrackWalls.toSegments(this.right, -1),
    ];
  }

  /**
   * Offset the centre line to one side. On the inside of a tight corner neighbouring offset points cross over
   * and form a loop: those points end up too close to the centre line and are dropped.
   */
  private static edge(track: Track, side: 1 | -1): Pt[] {
    const n = track.points.length;
    const reach = Math.ceil(60 / track.step);
    const out: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const d = i * track.step;
      const off = track.widthAt(d) / 2 + BARRIER_SETBACK;
      const p = track.pointBeside(d, side * off);
      let ok = true;
      for (let k = -reach; k <= reach && ok; k++) {
        const j = (i + k + n) % n;
        const c = track.points[j];
        if (!c) continue;
        const need = track.widthAt(j * track.step) / 2 + BARRIER_SETBACK - 0.05;
        if ((c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 < Math.min(off - 0.05, need) ** 2) ok = false;
      }
      if (ok) out.push(p);
    }
    return out;
  }

  /** @param inward +1 if the track lies to the right of the polyline direction, -1 if to the left */
  private static toSegments(line: readonly Pt[], inward: 1 | -1): WallSegment[] {
    const segs: WallSegment[] = [];
    for (let i = 0; i < line.length; i++) {
      const a = line[i];
      const b = line[(i + 1) % line.length];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const tx = (b[0] - a[0]) / len;
      const ty = (b[1] - a[1]) / len;
      segs.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], nx: -ty * inward, ny: tx * inward });
    }
    return segs;
  }
}
