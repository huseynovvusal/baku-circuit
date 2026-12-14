import { hashf } from '@/core/rng';
import { mod } from '@/core/math';
import type { Track } from '../track';
import type { CornerDir, CornerInfo, PitLaneInfo, Pt } from '../types';
import { SPONSORS } from './types';

/** A numbered corner with where its turning starts and ends (lap metres). */
export interface LapCorner {
  readonly number: number;
  readonly at: number;
  readonly from: number;
  readonly to: number;
  readonly dir: CornerDir;
  /** total turning, degrees, positive */
  readonly angle: number;
  /** smallest radius of the centre line, metres */
  readonly radius: number;
  /** +1 if the outside of the corner is right of the racing direction, -1 if left */
  readonly outside: 1 | -1;
}

/** Corners as the dressing needs them; uses the corner file when there is one, else guesses the extent. */
export function lapCorners(track: Track, info: readonly CornerInfo[] = []): LapCorner[] {
  return track.corners.map((c, i) => {
    const full = info[i];
    const angle = Math.abs(c.angle);
    return {
      number: c.number,
      at: c.at,
      from: full?.from ?? c.at - 30,
      to: full?.to ?? c.at + 30,
      dir: c.dir,
      angle,
      radius: full?.radius ?? 40,
      outside: c.dir === 'L' ? 1 : -1,
    };
  });
}

/** Is lap distance d inside [from, to], going forward round the lap (the range may cross the start line)? */
export function inLapRange(d: number, from: number, to: number, length: number): boolean {
  return mod(d - from, length) <= mod(to - from, length);
}

/** Forward distance from a to b round the lap. */
export function lapGap(a: number, b: number, length: number): number {
  return mod(b - a, length);
}

/** Shortest distance between two lap distances, either way round. */
export function lapDistance(a: number, b: number, length: number): number {
  const g = mod(b - a, length);
  return Math.min(g, length - g);
}

/** A corner that needs real braking: this much turning or more. */
export const BIG_CORNER_DEG = 60;
/** Corners with less turning than this are flat out and do not end a straight. */
const MINOR_CORNER_DEG = 30;

/** The previous corner that ends a straight, going backwards from corner k. */
export function previousMajor(corners: readonly LapCorner[], k: number): LapCorner | null {
  for (let j = 1; j < corners.length; j++) {
    const c = corners[mod(k - j, corners.length)];
    if (c && c.angle >= MINOR_CORNER_DEG) return c;
  }
  return null;
}

/** Straights: from the end of one real corner to the start of the next one, longer than `min` metres. */
export function straights(
  corners: readonly LapCorner[],
  length: number,
  min: number,
): { from: number; to: number; into: LapCorner }[] {
  const out: { from: number; to: number; into: LapCorner }[] = [];
  corners.forEach((c, k) => {
    if (c.angle < MINOR_CORNER_DEG) return;
    const prev = previousMajor(corners, k);
    if (!prev) return;
    if (lapGap(prev.to, c.from, length) >= min) out.push({ from: prev.to, to: c.from, into: c });
  });
  return out;
}

/**
 * One sponsor per stretch of track, as on the real street circuit: the banners change at the corners. A
 * stretch runs from one corner apex to the next; stretches shorter than `minLength` join the one before.
 */
export class SponsorPlan {
  private readonly starts: number[] = [];
  private readonly sponsors: number[] = [];

  constructor(
    private readonly track: Track,
    corners: readonly LapCorner[],
    seed: number,
    minLength = 160,
  ) {
    const cuts = corners.map((c) => c.at).sort((a, b) => a - b);
    let last = -Infinity;
    for (const at of cuts) {
      if (at - last < minLength) continue;
      this.starts.push(at);
      last = at;
    }
    // the last stretch wraps round to the first cut; drop the last cut if that stretch would be too short
    const first = this.starts[0];
    const lastCut = this.starts[this.starts.length - 1];
    if (first !== undefined && lastCut !== undefined && this.starts.length > 1)
      if (lapGap(lastCut, first, track.length) < minLength) this.starts.pop();
    let prev = -1;
    this.starts.forEach((_, i) => {
      let s = Math.floor(hashf(i, 7, seed) * SPONSORS.length);
      if (s === prev)
        s = (s + 1 + Math.floor(hashf(i, 8, seed) * (SPONSORS.length - 1))) % SPONSORS.length;
      if (i === this.starts.length - 1 && s === this.sponsors[0]) s = (s + 1) % SPONSORS.length;
      if (s === prev) s = (s + 1) % SPONSORS.length;
      this.sponsors.push(s);
      prev = s;
    });
  }

  /** Sponsor index at a lap distance. */
  at(d: number): number {
    const x = this.track.wrap(d);
    let k = this.starts.length - 1;
    for (let i = 0; i < this.starts.length; i++) if ((this.starts[i] ?? 0) <= x) k = i;
    return this.sponsors[k] ?? 0;
  }

  get stretches(): number {
    return this.starts.length;
  }
}

/** Walk a polyline and call back once per piece of `step` metres laid end to end: piece centre and direction. */
export function walkPieces(
  line: readonly Pt[],
  step: number,
  closed: boolean,
  each: (x: number, y: number, angle: number) => void,
): void {
  const first = line[0];
  if (!first) return;
  const n = line.length;
  const last = closed ? n : n - 1;
  let from: Pt = first;
  let i = 1;
  for (let guard = 0; guard < n * 8 && i <= last; guard++) {
    const to = line[i % n];
    if (!to) break;
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (d < step) {
      i++;
      continue;
    }
    const dx = (to[0] - from[0]) / d;
    const dy = (to[1] - from[1]) / d;
    const end: Pt = [from[0] + dx * step, from[1] + dy * step];
    each((from[0] + end[0]) / 2, (from[1] + end[1]) / 2, Math.atan2(dy, dx));
    from = end;
  }
}

/** Pit lane facts the dressing needs, with defaults for a track without a pit lane file. */
export interface PitFacts {
  readonly entry: number;
  readonly exit: number;
  readonly wallFrom: number;
  readonly wallTo: number;
}

export function pitFacts(info: PitLaneInfo | null | undefined): PitFacts | null {
  if (!info) return null;
  return { entry: info.entry, exit: info.exit, wallFrom: info.wallFrom, wallTo: info.wallTo };
}
