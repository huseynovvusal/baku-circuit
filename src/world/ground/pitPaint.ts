import type { Track } from '../track';
import type { Pt } from '../types';
import { numberCells, numberColumns } from './glyphs';
import { Paint, Surface, type GroundSink } from './kinds';

/** Pit lane width, metres; the fast lane is on the track side, the working lane by the garages. */
const PIT_WIDTH = 9;
/** Metres from the lane centre to the line between fast lane and working lane (garage side). */
const DIVIDER = -1;
/** The lane counts as beside the pit wall once it is this far from the track centre line. */
const WALL_OFFSET = 12.3;
/** Pit speed limit painted after the limit line, km/h. */
const SPEED_LIMIT = 80;

interface PitSample {
  readonly p: Pt;
  /** unit vector of travel and its right-hand normal */
  readonly ux: number;
  readonly uy: number;
  /** metres from the track centre line (negative = left) */
  readonly trackOffset: number;
  readonly trackHalf: number;
}

/**
 * The pit lane beside the start straight: its asphalt where it runs off the track, the edge lines, the line
 * between fast and working lane, the speed limit lines where the pit wall starts and ends (with the limit
 * painted after the first) and the entry and exit lines where the lane splits from the track.
 */
export function addPitLane(sink: GroundSink, track: Track): void {
  const s = samples(track);
  if (s.length < 3) return;
  const beside = (q: PitSample, off: number, along = 0): Pt => [
    q.p[0] - q.uy * off + q.ux * along,
    q.p[1] + q.ux * off + q.uy * along,
  ];
  // the stretch where the lane is off the track (its centre past the track's edge)
  const off = s.map((q) => Math.abs(q.trackOffset) >= q.trackHalf - 1);
  const i0 = Math.max(0, off.indexOf(true) - 1);
  const i1 = Math.min(s.length - 1, off.lastIndexOf(true) + 1);
  if (i1 <= i0) return;
  const run = s.slice(i0, i1 + 1);
  const h = PIT_WIDTH / 2;
  sink.surface(Surface.Pit, [
    ...run.map((q) => beside(q, -h)),
    ...run.map((q) => beside(q, h)).reverse(),
  ]);
  sink.line(
    Paint.Line,
    run.map((q) => beside(q, -h + 0.2)),
    0.2,
  );
  // entry and exit lines: the track-side edge of the lane wherever it lies beyond the track's edge line
  let piece: Pt[] = [];
  const flush = (): void => {
    if (piece.length >= 2) sink.line(Paint.Line, piece, 0.25);
    piece = [];
  };
  for (const q of run) {
    if (Math.abs(q.trackOffset) - (h - 0.2) >= q.trackHalf - 0.3) piece.push(beside(q, h - 0.2));
    else flush();
  }
  flush();
  // along the pit wall: lane divider, speed limit lines and the limit
  const wall = run.map((q) => Math.abs(q.trackOffset) >= WALL_OFFSET);
  const w0 = wall.indexOf(true);
  const w1 = wall.lastIndexOf(true);
  if (w0 < 0 || w1 <= w0) return;
  const lane = run.slice(w0, w1 + 1);
  sink.line(
    Paint.Line,
    lane.map((q) => beside(q, DIVIDER)),
    0.15,
  );
  for (const q of [lane[0], lane[lane.length - 1]])
    if (q)
      sink.fill(Paint.Line, [
        beside(q, -h, -0.25),
        beside(q, h, -0.25),
        beside(q, h, 0.25),
        beside(q, -h, 0.25),
      ]);
  const first = lane[2] ?? lane[0];
  if (!first) return;
  const cell = 0.3;
  const centre = (DIVIDER + h) / 2;
  const left = centre - (numberColumns(SPEED_LIMIT) * cell) / 2;
  for (const g of numberCells(SPEED_LIMIT)) {
    const a1 = 5 * cell - g.row * cell;
    const a0 = a1 - cell;
    const o0 = left + g.col * cell;
    const o1 = o0 + cell;
    sink.fill(Paint.Line, [
      beside(first, o0, a0),
      beside(first, o0, a1),
      beside(first, o1, a1),
      beside(first, o1, a0),
    ]);
  }
}

function samples(track: Track): PitSample[] {
  const p = track.pitLane;
  const out: PitSample[] = [];
  let hint: number | undefined;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const q = p[i];
    if (!a || !b || !q) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-6) continue;
    const loc = track.locate(q[0], q[1], hint);
    hint = loc.index;
    out.push({
      p: q,
      ux: (b[0] - a[0]) / len,
      uy: (b[1] - a[1]) / len,
      trackOffset: loc.offset,
      trackHalf: track.widthAt(loc.d) / 2,
    });
  }
  return out;
}
