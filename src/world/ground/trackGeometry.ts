import { angDiff } from '@/core/math';
import type { Track } from '../track';
import type { Pt } from '../types';

/**
 * Smooth placement beside the centre line. Track.pointBeside uses the heading of the nearest sample, which
 * steps by up to 15 degrees in a tight corner and makes painted edges saw-toothed. Here the heading is
 * interpolated between samples as well as the position.
 */
export class TrackFrame {
  constructor(readonly track: Track) {}

  heading(d: number): number {
    const t = this.track;
    const n = t.points.length;
    const u = t.wrap(d) / t.step;
    const i = Math.floor(u);
    const f = u - i;
    const h0 = t.headings[i % n] ?? 0;
    const h1 = t.headings[(i + 1) % n] ?? h0;
    return h0 + angDiff(h1, h0) * f;
  }

  /** A point `offset` metres right of the centre line at lap distance d. */
  beside(d: number, offset: number): Pt {
    const [x, y] = this.track.pointAt(d);
    const h = this.heading(d);
    return [x - Math.sin(h) * offset, y + Math.cos(h) * offset];
  }

  /** A point given in local track coordinates: `along` metres ahead of d and `offset` metres to the right. */
  local(d: number, along: number, offset: number): Pt {
    const [x, y] = this.beside(d, offset);
    const h = this.heading(d);
    return [x + Math.cos(h) * along, y + Math.sin(h) * along];
  }

  width(d: number): number {
    return this.track.widthAt(d);
  }

  /** Points from d0 to d1 about every `step` metres, at an offset that may vary along the lap. */
  polyline(d0: number, d1: number, offset: (d: number) => number, step = 1): Pt[] {
    const count = Math.max(1, Math.ceil((d1 - d0) / step));
    const pts: Pt[] = [];
    for (let k = 0; k <= count; k++) {
      const d = d0 + ((d1 - d0) * k) / count;
      pts.push(this.beside(d, offset(d)));
    }
    return pts;
  }

  /** The band between two offsets from d0 to d1 as a closed polygon. */
  band(
    d0: number,
    d1: number,
    inner: (d: number) => number,
    outer: (d: number) => number,
    step = 1,
  ): Pt[] {
    return [...this.polyline(d0, d1, inner, step), ...this.polyline(d0, d1, outer, step).reverse()];
  }
}

/** Calls fn for consecutive pieces [a, b] of at most `piece` metres covering d0..d1. */
export function pieces(
  d0: number,
  d1: number,
  piece: number,
  fn: (a: number, b: number) => void,
): void {
  for (let a = d0; a < d1 - 1e-6; a += piece) fn(a, Math.min(d1, a + piece));
}
