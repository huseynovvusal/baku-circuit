import { clamp, smoothstep } from '@/core/math';
import type { Track } from '../track';

/** A corner seen from the ground painter: where it starts, its apex and where it ends, lap metres. */
export interface CornerSpan {
  readonly number: number;
  /** -1 = left-hander (inside on the left), +1 = right-hander */
  readonly side: -1 | 1;
  readonly angle: number;
  readonly from: number;
  readonly at: number;
  readonly to: number;
}

/** Curvature averaged over three samples, so a single noisy sample does not end a corner. */
function smoothCurv(track: Track, i: number): number {
  const n = track.points.length;
  const c = track.curvature;
  return ((c[(i - 1 + n) % n] ?? 0) + (c[i % n] ?? 0) + (c[(i + 1) % n] ?? 0)) / 3;
}

/**
 * Where each numbered corner turns: from the apex outwards while the curvature stays above a third of its
 * peak, at most 100 m either way. Distances may run past the ends of the lap (no wrapping).
 */
export function cornerSpans(track: Track): CornerSpan[] {
  const n = track.points.length;
  const reach = Math.ceil(100 / track.step);
  return track.corners.map((c) => {
    const side: -1 | 1 = c.dir === 'L' ? -1 : 1;
    const ia = Math.round(c.at / track.step);
    let peak = 0;
    for (let k = -3; k <= 3; k++) peak = Math.max(peak, smoothCurv(track, (ia + k + n) % n) * side);
    const limit = Math.max(peak / 3, 0.004);
    let a = 0;
    while (a < reach && smoothCurv(track, (ia - a - 1 + n) % n) * side > limit) a++;
    let b = 0;
    while (b < reach && smoothCurv(track, (ia + b + 1) % n) * side > limit) b++;
    return {
      number: c.number,
      side,
      angle: c.angle,
      from: c.at - Math.max(a, 1) * track.step,
      at: c.at,
      to: c.at + Math.max(b, 1) * track.step,
    };
  });
}

/** Signed distance from a to b along a closed lap, in (-length/2, length/2]. */
export function lapDelta(a: number, b: number, length: number): number {
  let d = (b - a) % length;
  if (d > length / 2) d -= length;
  if (d <= -length / 2) d += length;
  return d;
}

/**
 * A plausible racing line as an offset from the centre line (metres right) at every sample: out wide before
 * a corner, clipping the inside at the apex, out wide again on the exit. Gentle kinks move the line less.
 */
export function racingLine(track: Track, corners: readonly CornerSpan[]): Float64Array {
  const n = track.points.length;
  const keys: { d: number; o: number }[] = [];
  for (const c of corners) {
    const k = clamp(c.angle / 70, 0.2, 1);
    keys.push({ d: c.from - 25, o: -c.side * 0.75 * k });
    keys.push({ d: c.at, o: c.side * k });
    keys.push({ d: c.to + 30, o: -c.side * 0.75 * k });
  }
  keys.sort((p, q) => p.d - q.d);
  const out = new Float64Array(n);
  if (keys.length === 0) return out;
  for (let i = 0; i < n; i++) {
    const d = i * track.step;
    // the keys either side of d on the closed lap
    let prev = keys[keys.length - 1] ?? { d: 0, o: 0 };
    let prevGap = Infinity;
    let next = keys[0] ?? prev;
    let nextGap = Infinity;
    for (const key of keys) {
      const g = lapDelta(d, key.d, track.length);
      if (g <= 0 && -g < prevGap) {
        prevGap = -g;
        prev = key;
      }
      if (g > 0 && g < nextGap) {
        nextGap = g;
        next = key;
      }
    }
    const span = prevGap + nextGap;
    const t = span > 0 && Number.isFinite(span) ? smoothstep(prevGap / span) : 0;
    const lim = Math.max(0, track.widthAt(d) / 2 - 1.6);
    out[i] = clamp(prev.o + (next.o - prev.o) * t, -1, 1) * lim;
  }
  return out;
}
