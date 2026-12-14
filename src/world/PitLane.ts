import { angDiff, clamp } from '@/core/math';
import type { Track } from './track';
import type { Pt } from './types';

/** Half width of the lane between the pit wall and the garage fronts, metres (10 m lane). */
export const PIT_LANE_HALF = 5;
/** Half width of the entry and exit strips on the edge of the track, metres (the track barrier is their outer wall). */
export const PIT_STRIP_HALF = 1.2;
/** Painted asphalt half width of the walled lane, metres. */
export const PIT_ASPHALT_HALF = 4.5;
/** The entry and exit lines are painted this far outside the lane's edge (to their middle), metres. */
const PIT_LINE_INSET = 0.15;
/** Line between the fast lane (track side) and the working lane (garage side), metres right of the lane centre. */
export const PIT_DIVIDER = -1;
/** Where cars run in the fast lane and where they stop in a box, metres right of the lane centre. */
export const FAST_LANE = 1.8;
export const BOX_LINE = -2.75;
/** Teams, one box each; team-mates share it. */
export const PIT_TEAMS = 10;
/** Distance between two team boxes (three 8 m bays: two for the team garage, one sponsor bay), metres. */
export const BOX_PITCH = 24;
/**
 * The first box this far past the first speed line, metres (rounded up to a whole bay). At Baku the first
 * eleven bays stay sponsor bays: a map building stands behind bays 7 to 10, and the ten team garages need 30
 * bays in a row.
 */
const BOX_LEAD = 88;
/** One pit building bay, metres (SIZE.pitBuilding.length). */
export const BAY_LENGTH = 8;
/** A car waiting for its team-mate stops this far behind the box, metres. */
export const QUEUE_GAP = 8;
/** The lane counts as behind the pit wall (speed limit) once its centre is this far left of the track centre. */
const WALL_OFFSET = 12.3;
/**
 * The pit entry and exit lines (the lane's track-side edge where it shares the track's asphalt) are painted
 * where the lane centre is at least this far left of the track centre, metres.
 */
export const PIT_LINE_FROM = 3.5;
/** Track offset of the lane centre (metres left) from which the lane takes its full width, and up to which it is a strip. */
const FULL_FROM = 12;
const STRIP_UP_TO = 6.5;

/** A team's pit box: where its cars stop. */
export interface PitBox {
  readonly team: number;
  /** metres along the lane */
  readonly s: number;
}

/** Where a world position sits relative to the pit lane. */
export interface LanePosition {
  /** metres along the lane from where it leaves the lap */
  s: number;
  /** metres right of the lane centre line, looking in the racing direction */
  lateral: number;
  /** nearest lane sample */
  index: number;
}

/**
 * The pit lane as drivable geometry: its centre line (open, racing direction), its width, where the speed
 * limit starts and ends, and the team boxes. Built once from the track; pure.
 */
export class PitLane {
  readonly points: readonly Pt[];
  readonly length: number;
  /** metres along the lane at every point */
  readonly cum: Float64Array;
  readonly headings: Float64Array;
  /** signed curvature at every point, 1/m (positive = turning right on screen) */
  readonly curvature: Float64Array;
  /** metres right of the track centre line at every point (negative: the lane is on the left) */
  readonly trackOffset: Float64Array;
  /** lap distance of every point */
  readonly lapAt: Float64Array;
  /** half width of the track beside every point, metres */
  readonly trackHalf: Float64Array;
  /** speed lines: the limit applies from limitFrom to limitTo (metres along the lane) */
  readonly limitFrom: number;
  readonly limitTo: number;
  readonly boxes: readonly PitBox[];
  /** the pit exit line runs from the last speed line to here, metres along the lane */
  readonly exitLineTo: number;

  constructor(track: Track) {
    const p = track.pitLane;
    if (p.length < 3) throw new Error('The pit lane needs at least 3 points');
    this.points = p;
    const n = p.length;
    this.cum = new Float64Array(n);
    this.headings = new Float64Array(n);
    this.curvature = new Float64Array(n);
    this.trackOffset = new Float64Array(n);
    this.lapAt = new Float64Array(n);
    this.trackHalf = new Float64Array(n);
    for (let i = 1; i < n; i++) {
      const a = p[i - 1] ?? [0, 0];
      const b = p[i] ?? [0, 0];
      this.cum[i] = (this.cum[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.cum[n - 1] ?? 0;
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)] ?? [0, 0];
      const b = p[Math.min(n - 1, i + 1)] ?? [0, 0];
      this.headings[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const ds = (this.cum[i1] ?? 0) - (this.cum[i0] ?? 0);
      this.curvature[i] = ds > 0 ? angDiff(this.headings[i1] ?? 0, this.headings[i0] ?? 0) / ds : 0;
    }
    let hint: number | undefined;
    for (let i = 0; i < n; i++) {
      const q = p[i] ?? [0, 0];
      const at = track.locate(q[0], q[1], hint);
      hint = at.index;
      this.trackOffset[i] = at.offset;
      this.lapAt[i] = at.d;
      this.trackHalf[i] = track.widthAt(at.d) / 2;
    }
    let first = -1;
    let last = -1;
    for (let i = 0; i < n; i++)
      if (Math.abs(this.trackOffset[i] ?? 0) >= WALL_OFFSET) {
        if (first < 0) first = i;
        last = i;
      }
    this.limitFrom = first < 0 ? 0 : (this.cum[first] ?? 0);
    this.limitTo = last < 0 ? this.length : (this.cum[last] ?? this.length);
    let exitTo = this.limitTo;
    for (let i = 0; i < n; i++) {
      const s = this.cum[i] ?? 0;
      if (s > this.limitTo && -(this.trackOffset[i] ?? 0) >= PIT_LINE_FROM) exitTo = s;
    }
    this.exitLineTo = exitTo;
    const s0 = Math.ceil((this.limitFrom + BOX_LEAD) / BAY_LENGTH) * BAY_LENGTH;
    const boxes: PitBox[] = [];
    for (let t = 0; t < PIT_TEAMS; t++) boxes.push({ team: t, s: s0 + t * BOX_PITCH });
    this.boxes = boxes;
  }

  /** Index of the segment that holds s, and the share along it. */
  private segment(s: number): { i: number; t: number } {
    const n = this.points.length;
    const c = clamp(s, 0, this.length);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((this.cum[mid] ?? 0) <= c) lo = mid;
      else hi = mid;
    }
    const a = this.cum[lo] ?? 0;
    const b = this.cum[hi] ?? a;
    return { i: lo, t: b > a ? (c - a) / (b - a) : 0 };
  }

  /** Heading of the lane at s, radians (interpolated). */
  headingAt(s: number): number {
    const { i, t } = this.segment(s);
    const a = this.headings[i] ?? 0;
    const b = this.headings[Math.min(this.points.length - 1, i + 1)] ?? a;
    return a + angDiff(b, a) * t;
  }

  curvatureAt(s: number): number {
    const { i, t } = this.segment(s);
    const a = this.curvature[i] ?? 0;
    const b = this.curvature[Math.min(this.points.length - 1, i + 1)] ?? a;
    return a + (b - a) * t;
  }

  /** Metres left of the track centre line of the lane centre at s (positive = left). */
  leftOfTrackAt(s: number): number {
    const { i, t } = this.segment(s);
    const a = this.trackOffset[i] ?? 0;
    const b = this.trackOffset[Math.min(this.points.length - 1, i + 1)] ?? a;
    return -(a + (b - a) * t);
  }

  /**
   * Metres right of the lane centre at s of a line `inside` metres in from the track's left edge (where the lane
   * runs on the track at its ends: the line a car joining or leaving the track keeps to).
   */
  edgeLateralAt(s: number, inside: number): number {
    const { i, t } = this.segment(s);
    const a = this.trackHalf[i] ?? 0;
    const b = this.trackHalf[Math.min(this.points.length - 1, i + 1)] ?? a;
    return this.leftOfTrackAt(s) - (a + (b - a) * t - inside);
  }

  /** A point `lateral` metres right of the lane centre at s. Past either end the lane carries on straight. */
  pointAt(s: number, lateral = 0): Pt {
    const { i, t } = this.segment(s);
    const a = this.points[i] ?? [0, 0];
    const b = this.points[Math.min(this.points.length - 1, i + 1)] ?? a;
    const h = this.headingAt(s);
    const over = s < 0 ? s : s > this.length ? s - this.length : 0;
    const x = a[0] + (b[0] - a[0]) * t + Math.cos(h) * over;
    const y = a[1] + (b[1] - a[1]) * t + Math.sin(h) * over;
    return [x - Math.sin(h) * lateral, y + Math.cos(h) * lateral];
  }

  /** Half width of the lane at s: a strip on the track edge, the full lane behind the pit wall. */
  halfWidthAt(s: number): number {
    const off = this.leftOfTrackAt(s);
    const w = clamp((off - STRIP_UP_TO) / (FULL_FROM - STRIP_UP_TO), 0, 1);
    return PIT_STRIP_HALF + (PIT_LANE_HALF - PIT_STRIP_HALF) * w;
  }

  /** Metres right of the lane centre of the middle of the painted entry and exit lines at s (the track side). */
  lineLateralAt(s: number): number {
    return Math.min(this.halfWidthAt(s), PIT_ASPHALT_HALF) + PIT_LINE_INSET;
  }

  /** Is s between the speed lines? */
  inLimitZone(s: number): boolean {
    return s >= this.limitFrom && s <= this.limitTo;
  }

  /** The box of a team (car id modulo PIT_TEAMS). */
  boxOf(team: number): PitBox {
    const b = this.boxes[((team % PIT_TEAMS) + PIT_TEAMS) % PIT_TEAMS];
    if (!b) throw new Error('No pit box');
    return b;
  }

  /**
   * Project a world position onto the lane. With a hint (last known index) only nearby points are searched.
   * Positions before the start or after the end are measured along the lane's end directions.
   */
  locate(x: number, y: number, hint?: number): LanePosition {
    const n = this.points.length;
    let best = -1;
    let bestD2 = Infinity;
    const scan = (from: number, to: number): void => {
      for (let i = Math.max(0, from); i <= Math.min(n - 1, to); i++) {
        const q = this.points[i] ?? [0, 0];
        const d2 = (q[0] - x) ** 2 + (q[1] - y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
    };
    if (hint !== undefined) scan(hint - 6, hint + 6);
    if (best < 0 || bestD2 > 30 * 30) scan(0, n - 1);
    const q = this.points[best] ?? [0, 0];
    const h = this.headings[best] ?? 0;
    const dx = x - q[0];
    const dy = y - q[1];
    return {
      s: (this.cum[best] ?? 0) + dx * Math.cos(h) + dy * Math.sin(h),
      lateral: -dx * Math.sin(h) + dy * Math.cos(h),
      index: best,
    };
  }

  /** Is a lane position on the lane's own asphalt (inside its walls)? */
  inside(at: LanePosition, margin = 0): boolean {
    return (
      at.s >= 0 && at.s <= this.length && Math.abs(at.lateral) <= this.halfWidthAt(at.s) + margin
    );
  }
}
