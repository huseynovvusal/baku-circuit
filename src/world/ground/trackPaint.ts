import { clamp, smoothstep } from '@/core/math';
import { mulberry32 } from '@/core/rng';
import { startGrid } from '@/race/StartGrid';
import type { Track } from '../track';
import { BARRIER_SETBACK } from '../TrackWalls';
import { cornerSpans, lapDelta, racingLine, type CornerSpan } from './corners';
import { numberCells, numberColumns } from './glyphs';
import { Paint, Surface, type GroundSink } from './kinds';
import { addPitLane } from './pitPaint';
import { circle } from './streetPaint';
import { pieces, TrackFrame } from './trackGeometry';

/** Baku's big stops with painted run-off on the outside: T1, T3, T15, T16. */
export const DEFAULT_RUNOFF_CORNERS: readonly number[] = [1, 3, 15, 16];
/**
 * Run-off painted red and white all the way, braking zone included: the big square at T15/T16 in front of
 * the Azneft stand (photos: docs/research/refs-ui/baku-2026-azneft-grandstand-runoff-paint.jpg).
 */
export const HATCHED_RUNOFF_CORNERS: readonly number[] = [15, 16];
/** Lap metres of the front line of the pole position box (the start line is at 0). */
export const GRID_FIRST_LINE = -6;
export const GRID_SLOTS = 20;

/** Edge line: centre this far in from the edge of the racing surface, and its width. */
export const EDGE_IN = 0.3;
export const EDGE_W = 0.25;
/** Kerbs reach from this far inside the edge out to the barrier. */
const KERB_IN = 0.6;
const KERB_BLOCK = 1;
/** How far the outside edge line moves in where run-off is painted beside it. */
export const RUNOFF_INSET = 2.4;

interface Interval {
  from: number;
  to: number;
}

/**
 * The race track: asphalt, edge lines, kerbs, painted run-off, start line, grid, worn lane markings of the
 * public road, repairs, manholes, rubber on the racing line and the pit lane.
 */
export function addTrackPaint(
  sink: GroundSink,
  track: Track,
  runoffCorners: readonly number[],
): void {
  const f = new TrackFrame(track);
  const L = track.length;
  const spans = cornerSpans(track);
  const runoffs = spans.filter((c) => c.angle >= 40 && runoffCorners.includes(c.number));
  const inset = runoffInset(runoffs, L);
  const edge = (d: number, k: -1 | 1): number => f.width(d) / 2 - inset(d, k);

  pieces(0, L, 16, (a, b) => {
    sink.surface(
      Surface.Track,
      f.band(
        a,
        b,
        (d) => -(f.width(d) / 2 + BARRIER_SETBACK),
        (d) => f.width(d) / 2 + BARRIER_SETBACK,
        2,
      ),
    );
  });

  const kerbs = kerbIntervals(spans, runoffs);
  addRubber(sink, f, spans);
  addLaneFades(sink, f, kerbs);
  addRepairs(sink, f);
  for (const k of [-1, 1] as const)
    pieces(0, L, 32, (a, b) => {
      sink.line(
        Paint.Line,
        f.polyline(a, b, (d) => k * (edge(d, k) - EDGE_IN)),
        EDGE_W,
      );
    });
  for (const c of runoffs) addRunoff(sink, f, c, inset);
  for (const k of [-1, 1] as const)
    for (const iv of kerbs[k === -1 ? 0 : 1]) addKerb(sink, f, iv, k);
  addStartAndGrid(sink, f);
  addPitLane(sink, track);
}

/** Zone of a run-off corner on its outside, lap metres relative to the corner. */
export const runoffZone = (c: CornerSpan): Interval => ({ from: c.from - 30, to: c.to + 30 });

/** How far the outside edge is moved in at lap distance d on side k (smooth in and out over 8 m). */
export function runoffInset(
  runoffs: readonly CornerSpan[],
  length: number,
): (d: number, k: -1 | 1) => number {
  return (d, k) => {
    let best = 0;
    for (const c of runoffs) {
      if (-c.side !== k) continue;
      const z = runoffZone(c);
      const u = c.at + lapDelta(c.at, d, length);
      const t = Math.min(clamp((u - z.from) / 8, 0, 1), clamp((z.to - u) / 8, 0, 1));
      best = Math.max(best, RUNOFF_INSET * smoothstep(t));
    }
    return best;
  };
}

/**
 * Kerbs from the corner data, [left, right]: on the inside round the apex of every corner, on the outside at
 * the exit of corners of 30 degrees or more, and on the outside at the entry of the big ones. Corners with
 * painted run-off get no outside kerb. Overlapping kerbs on one side join up.
 */
export function kerbIntervals(
  spans: readonly CornerSpan[],
  runoffs: readonly CornerSpan[] = [],
): [Interval[], Interval[]] {
  const out: [Interval[], Interval[]] = [[], []];
  const put = (k: -1 | 1, from: number, to: number): void => {
    out[k === -1 ? 0 : 1].push({ from, to });
  };
  for (const c of spans) {
    if (c.angle < 12) continue;
    put(c.side, c.at - 0.5 * (c.at - c.from) - 4, c.at + 0.5 * (c.to - c.at) + 4);
    if (runoffs.includes(c)) continue;
    if (c.angle >= 30) put(-c.side as -1 | 1, c.at + 0.3 * (c.to - c.at), c.to + 12);
    if (c.angle >= 70) put(-c.side as -1 | 1, c.from - 14, c.from + 4);
  }
  return [merge(out[0]), merge(out[1])];
}

function merge(list: Interval[]): Interval[] {
  const sorted = [...list].sort((p, q) => p.from - q.from);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.from <= last.to + 3) last.to = Math.max(last.to, iv.to);
    else out.push({ ...iv });
  }
  return out;
}

/** Red and white blocks, 1 m long, with the first and last block tapered into the edge. */
function addKerb(sink: GroundSink, f: TrackFrame, iv: Interval, k: -1 | 1): void {
  const outer = (d: number): number => k * (f.width(d) / 2 + BARRIER_SETBACK);
  const inner = (d: number): number => {
    const taper = clamp(Math.min(d - iv.from, iv.to - d) / 1.5, 0, 1);
    return k * (f.width(d) / 2 + BARRIER_SETBACK - (KERB_IN + BARRIER_SETBACK) * taper);
  };
  for (let a = Math.floor(iv.from / KERB_BLOCK) * KERB_BLOCK; a < iv.to; a += KERB_BLOCK) {
    const d0 = Math.max(a, iv.from);
    const d1 = Math.min(a + KERB_BLOCK, iv.to);
    if (d1 - d0 < 0.05) continue;
    const red = (Math.round(a / KERB_BLOCK) & 1) === 0;
    sink.fill(red ? Paint.KerbRed : Paint.KerbWhite, f.band(d0, d1, inner, outer, 0.5));
  }
}

/**
 * Painted run-off on the outside of a big stop: green with white chevrons where a car that misses its
 * braking point goes straight on, red and white stripes from the apex out of the corner. At the corners in
 * HATCHED_RUNOFF_CORNERS the stripes run the whole zone.
 */
function addRunoff(
  sink: GroundSink,
  f: TrackFrame,
  c: CornerSpan,
  inset: (d: number, k: -1 | 1) => number,
): void {
  const k = -c.side as -1 | 1;
  const z = runoffZone(c);
  const inner = (d: number): number => k * (f.width(d) / 2 - inset(d, k) - 0.1);
  const outer = (d: number): number => k * (f.width(d) / 2 + BARRIER_SETBACK);
  const hatched = HATCHED_RUNOFF_CORNERS.includes(c.number);
  const stripesFrom = hatched ? z.from : c.at;
  if (!hatched) paintEscape(sink, f, c, inset, inner, outer);
  pieces(stripesFrom, z.to, 12, (a, b) => {
    sink.fill(Paint.RunWhite, f.band(a, b, inner, outer, 0.5));
  });
  const skew = 1.3;
  for (let s = Math.ceil(stripesFrom / 2) * 2; s + 1 + skew <= z.to; s += 2)
    sink.fill(Paint.RunRed, [
      f.beside(s, inner(s)),
      f.beside(s + 1, inner(s + 1)),
      f.beside(s + 1 + skew, outer(s + 1 + skew)),
      f.beside(s + skew, outer(s + skew)),
    ]);
}

/**
 * The green escape before the apex, with white chevrons pointing the way out. Baku paints its escape strips
 * beside the kerbs green (docs/research/refs-ui/baku-2018-kerb-with-green-runoff-paint.jpg).
 */
function paintEscape(
  sink: GroundSink,
  f: TrackFrame,
  c: CornerSpan,
  inset: (d: number, k: -1 | 1) => number,
  inner: (d: number) => number,
  outer: (d: number) => number,
): void {
  const k = -c.side as -1 | 1;
  const z = runoffZone(c);
  pieces(z.from, c.at, 12, (a, b) => {
    sink.fill(Paint.RunGreen, f.band(a, b, inner, outer, 0.5));
  });
  for (let d = z.from + 7; d < c.at - 2; d += 3.5) {
    const ins = inset(d, k);
    if (ins < 1.6) continue;
    const mid = k * (f.width(d) / 2 + BARRIER_SETBACK / 2 - ins / 2);
    const half = (ins + BARRIER_SETBACK) / 2 - 0.5;
    sink.line(
      Paint.Line,
      [f.beside(d - 0.9, mid - half), f.beside(d, mid), f.beside(d - 0.9, mid + half)],
      0.22,
    );
  }
}

/** White start line, a chequered finish band and twenty numbered grid boxes behind it. */
function addStartAndGrid(sink: GroundSink, f: TrackFrame): void {
  const half = f.width(0) / 2 - EDGE_IN;
  sink.fill(
    Paint.Line,
    f.band(
      -0.6,
      1.0,
      () => -half,
      () => half,
      0.2,
    ),
  );
  const sq = 0.5;
  for (let row = 0; row < 2; row++)
    for (let col = 0; col * sq < half * 2 - 1e-6; col++) {
      if ((row + col) % 2 === 0) continue;
      const o0 = -half + col * sq;
      const o1 = Math.min(half, o0 + sq);
      const d0 = row * sq;
      sink.fill(Paint.Chequer, [
        f.beside(d0, o0),
        f.beside(d0 + sq, o0),
        f.beside(d0 + sq, o1),
        f.beside(d0, o1),
      ]);
    }
  startGrid(GRID_SLOTS).forEach((slot, i) => {
    const front = GRID_FIRST_LINE - slot.back;
    const o = slot.offset;
    sink.fill(
      Paint.Line,
      f.band(
        front - 0.2,
        front,
        () => o - 1.25,
        () => o + 1.25,
        0.5,
      ),
    );
    for (const e of [o - 1.25, o + 1.1])
      sink.fill(
        Paint.Line,
        f.band(
          front - 1.3,
          front - 0.2,
          () => e,
          () => e + 0.15,
          0.5,
        ),
      );
    // the place number, read by a driver sitting in the car: top of the digits towards the start line
    const cell = 0.25;
    const centre = o + Math.sign(o) * 2.3;
    const left = centre - (numberColumns(i + 1) * cell) / 2;
    for (const g of numberCells(i + 1)) {
      const d1 = front - g.row * cell;
      const d0 = d1 - cell;
      const o0 = left + g.col * cell;
      const o1 = o0 + cell;
      sink.fill(Paint.Line, [
        f.beside(d0, o0),
        f.beside(d1, o0),
        f.beside(d1, o1),
        f.beside(d0, o1),
      ]);
    }
  });
}

/** Lap metres taken by the grid and start line, kept clear of other markings. */
function inGridZone(d: number, length: number): boolean {
  const u = lapDelta(0, d, length);
  return u > GRID_FIRST_LINE - GRID_SLOTS * 8 - 6 && u < 6;
}

function inAny(d: number, kerbs: readonly Interval[][], margin: number): boolean {
  return kerbs.some((side) => side.some((iv) => d > iv.from - margin && d < iv.to + margin));
}

/**
 * Worn dashes of the public road's lanes, still showing through the race surface on the wide avenues:
 * 3 m dashes every 12 m, not in corners, on the grid or near kerbs.
 */
function addLaneFades(sink: GroundSink, f: TrackFrame, kerbs: readonly Interval[][]): void {
  const t = f.track;
  for (let s = 0; s + 3 < t.length; s += 12) {
    const w = f.width(s);
    if (w < 10.5 || inGridZone(s, t.length) || inAny(s, kerbs, 15)) continue;
    let bend = 0;
    for (let d = s - 12; d <= s + 15; d += 3) bend = Math.max(bend, Math.abs(t.curvatureAt(d)));
    if (bend > 0.01) continue;
    const lanes = Math.round(w / 3.5);
    for (let j = 1; j < lanes; j++) {
      const off = -w / 2 + (j * w) / lanes;
      sink.line(Paint.LaneFade, [f.beside(s, off), f.beside(s + 3, off)], 0.15, true);
    }
  }
}

/** Resurfaced patches and manhole covers, placed with a fixed seed. */
function addRepairs(sink: GroundSink, f: TrackFrame): void {
  const t = f.track;
  const rng = mulberry32(9071);
  for (let s = 20; s < t.length - 10; s += 55) {
    const r = [rng(), rng(), rng(), rng(), rng()] as const;
    if (inGridZone(s, t.length) || r[0] > 0.4) continue;
    const len = 2 + r[1] * 5;
    const wid = 1.2 + r[2] * 2.2;
    const room = f.width(s) / 2 - wid / 2 - 0.8;
    if (room <= 0) continue;
    const off = (r[3] * 2 - 1) * room;
    const d = s + r[4] * 30;
    sink.fill(
      Paint.Patch,
      f.band(
        d,
        d + len,
        () => off - wid / 2,
        () => off + wid / 2,
        1,
      ),
    );
  }
  for (let s = 35; s < t.length - 10; s += 70) {
    const r0 = rng();
    const r1 = rng();
    if (inGridZone(s, t.length) || r0 > 0.35) continue;
    const [x, y] = f.beside(s, (r1 * 2 - 1) * Math.max(0, f.width(s) / 2 - 1.5));
    sink.fill(Paint.Manhole, circle(x, y, 0.38, 14));
  }
}

/**
 * Rubber on the racing line: nested strokes that add up to a soft dark band, darkest in the middle, plus two
 * tyre tracks in each braking zone that grow darker towards the corner.
 */
function addRubber(sink: GroundSink, f: TrackFrame, spans: readonly CornerSpan[]): void {
  const t = f.track;
  const line = racingLine(t, spans);
  const n = t.points.length;
  const at = (d: number): number => {
    const u = t.wrap(d) / t.step;
    const i = Math.floor(u);
    const a = line[i % n] ?? 0;
    const b = line[(i + 1) % n] ?? a;
    return a + (b - a) * (u - i);
  };
  const bands: readonly [number, number][] = [
    [5.0, 22],
    [3.8, 24],
    [2.8, 26],
    [1.9, 28],
    [1.1, 30],
  ];
  pieces(0, t.length, 24, (a, b) => {
    const pts = f.polyline(a, b, at, 2);
    for (const [w, weight] of bands) sink.rubber(pts, w, weight);
  });
  for (const c of spans) {
    if (c.angle < 40) continue;
    const start = c.from - 90;
    const steps = 6;
    for (let k = 0; k < steps; k++) {
      const a = start + ((c.at - start) * k) / steps;
      const b = start + ((c.at - start) * (k + 1)) / steps;
      const weight = 18 + 12 * k;
      for (const side of [-0.8, 0.8])
        sink.rubber(
          f.polyline(a, b, (d) => at(d) + side, 2),
          0.45,
          weight,
        );
    }
  }
}
