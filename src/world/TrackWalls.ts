import type { PitLane } from './PitLane';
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
 * A pit lane wall is kept only where it stands at least this far beyond the track barrier line, metres: closer
 * than that the track barrier is the lane's wall. (Back-to-back walls are safe at any distance: the
 * WallCollider decides a car's side by where it was at the start of the tick.)
 */
const LANE_WALL_CLEAR = 0.3;

/** A stretch of lap distances, metres. */
export interface LapRange {
  readonly from: number;
  readonly to: number;
}

/** One open piece of a pit lane wall: points in the racing direction, side -1 = left (garage side). */
export interface LaneWall {
  readonly side: 1 | -1;
  readonly points: readonly Pt[];
}

/**
 * The barriers of a street circuit: one line on each side of the track, the whole way round, built once from
 * the centre line and the width profile. With a pit lane the left barrier opens where the lane passes through
 * it (where the lane leaves and rejoins the track) and the lane gets its own walls on both sides, except where
 * they would stand on the track.
 */
export class TrackWalls {
  /** closed polylines, racing direction */
  readonly left: readonly Pt[];
  readonly right: readonly Pt[];
  /** per point of `left`: false where the pit lane passes through the barrier */
  readonly leftSolid: readonly boolean[];
  /** lap distances where the left barrier is open for the pit lane */
  readonly leftGaps: readonly LapRange[];
  /** the pit lane's own walls (empty without a pit lane) */
  readonly laneWalls: readonly LaneWall[];
  readonly segments: readonly WallSegment[];

  constructor(track: Track, pit: PitLane | null = null) {
    this.left = TrackWalls.edge(track, -1);
    this.right = TrackWalls.edge(track, 1);
    this.leftSolid = pit ? TrackWalls.solidBeside(this.left, pit) : this.left.map(() => true);
    this.leftGaps = TrackWalls.gaps(track, this.left, this.leftSolid);
    this.laneWalls = pit ? laneWallPieces(track, pit) : [];
    const segs: WallSegment[] = [];
    if (this.leftSolid.every(Boolean)) segs.push(...TrackWalls.toSegments(this.left, 1, true));
    else
      for (const piece of TrackWalls.pieces(this.left, this.leftSolid))
        segs.push(...TrackWalls.toSegments(piece, 1, false));
    segs.push(...TrackWalls.toSegments(this.right, -1, true));
    // the track lies right of the left (garage side) wall and left of the right (pit wall side) one
    for (const w of this.laneWalls)
      segs.push(...TrackWalls.toSegments(w.points, w.side < 0 ? 1 : -1, false));
    this.segments = segs;
  }

  /** Is the left barrier open at a lap distance (pit lane mouth)? */
  leftOpenAt(d: number, length: number, margin = 2): boolean {
    for (const g of this.leftGaps) {
      const from = g.from - margin;
      const span = (((g.to + margin - from) % length) + length) % length;
      if ((((d - from) % length) + length) % length <= span) return true;
    }
    return false;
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

  /** false for barrier points the pit lane runs through: inside the lane's width. */
  private static solidBeside(line: readonly Pt[], pit: PitLane): boolean[] {
    let hint: number | undefined;
    return line.map(([x, y]) => {
      const at = pit.locate(x, y, hint);
      hint = at.index;
      if (at.s < 0 || at.s > pit.length) return true;
      return Math.abs(at.lateral) >= pit.halfWidthAt(at.s) - 0.05;
    });
  }

  private static gaps(track: Track, line: readonly Pt[], solid: readonly boolean[]): LapRange[] {
    const out: LapRange[] = [];
    let open: { from: number; to: number } | null = null;
    let hint: number | undefined;
    line.forEach(([x, y], i) => {
      if (solid[i] !== false) {
        if (open) out.push(open);
        open = null;
        return;
      }
      const at = track.locate(x, y, hint);
      hint = at.index;
      if (open) open.to = at.d;
      else open = { from: at.d, to: at.d };
    });
    if (open) out.push(open);
    return out;
  }

  /** Runs of solid points of a closed line as open pieces (a run that wraps round the start is joined up). */
  private static pieces(line: readonly Pt[], solid: readonly boolean[]): Pt[][] {
    const n = line.length;
    const start = solid.findIndex((s) => !s);
    if (start < 0) return [line.slice()];
    const out: Pt[][] = [];
    let piece: Pt[] = [];
    for (let k = 1; k <= n; k++) {
      const i = (start + k) % n;
      const p = line[i];
      if (solid[i] && p) piece.push(p);
      else {
        if (piece.length >= 2) out.push(piece);
        piece = [];
      }
    }
    if (piece.length >= 2) out.push(piece);
    return out;
  }

  /** @param inward +1 if the track lies to the right of the polyline direction, -1 if to the left */
  private static toSegments(line: readonly Pt[], inward: 1 | -1, closed: boolean): WallSegment[] {
    const segs: WallSegment[] = [];
    const count = closed ? line.length : line.length - 1;
    for (let i = 0; i < count; i++) {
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

/** Sampling of the pit lane walls, metres. */
const LANE_WALL_STEP = 2;

/**
 * The pit lane's walls: on both sides at the lane's half width, kept only where they stand clear beyond the
 * track barrier line (where the lane runs on the track edge, the track barrier is its wall). Open pieces.
 */
export function laneWallPieces(track: Track, pit: PitLane): LaneWall[] {
  const out: LaneWall[] = [];
  for (const side of [-1, 1] as const) {
    let piece: Pt[] = [];
    let hint: number | undefined;
    const flush = (): void => {
      if (piece.length >= 2) out.push({ side, points: piece });
      piece = [];
    };
    for (let s = 0; s <= pit.length; s += LANE_WALL_STEP) {
      const p = pit.pointAt(s, side * pit.halfWidthAt(s));
      const at = track.locate(p[0], p[1], hint);
      hint = at.index;
      const barrier = track.widthAt(at.d) / 2 + BARRIER_SETBACK;
      if (Math.abs(at.offset) >= barrier + LANE_WALL_CLEAR) piece.push(p);
      else flush();
    }
    flush();
  }
  return out;
}
