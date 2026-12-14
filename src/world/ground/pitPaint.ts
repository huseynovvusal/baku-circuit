import { BARRIER_SETBACK } from '../TrackWalls';
import { BOX_LINE, PIT_ASPHALT_HALF, PIT_DIVIDER, PIT_TEAMS, PitLane } from '../PitLane';
import type { Track } from '../track';
import type { Pt } from '../types';
import { numberCells, numberColumns } from './glyphs';
import { Paint, Surface, type GroundSink } from './kinds';

/** Pit speed limit painted after the limit line, km/h. */
const SPEED_LIMIT = 80;
/** Painting step along the lane, metres. */
const STEP = 1;
/** Entry and exit lines are painted where the lane centre is at least this far left of the track centre, metres. */
const LINE_FROM = 3.5;
/** Box marking: length and width of the outline, line width, metres. */
const BOX_LENGTH = 6.4;
const BOX_WIDTH = 2.8;
const BOX_STROKE = 0.12;
/** Size of one cell of the painted box number, metres. */
const BOX_DIGIT = 0.22;

/**
 * The pit lane on the ground: its asphalt where it runs off the track, the edge line on the garage side, the
 * pit entry and exit lines (the lane's track-side edge where it shares the track's asphalt: cars on the
 * track must not cross them), the full-width speed lines with the limit painted after the first, the line
 * between fast lane and working lane, and the ten team boxes.
 */
export function addPitLane(sink: GroundSink, track: Track): void {
  if (track.pitLane.length < 3) return;
  const lane = new PitLane(track);
  const at = (s: number, lateral: number): Pt => lane.pointAt(s, lateral);
  const range = (from: number, to: number, lateral: (s: number) => number): Pt[] => {
    const out: Pt[] = [];
    for (let s = from; s < to; s += STEP) out.push(at(s, lateral(s)));
    out.push(at(to, lateral(to)));
    return out;
  };
  const trackHalf = (s: number): number => {
    const [x, y] = at(s, 0);
    return track.widthAt(track.locate(x, y).d) / 2;
  };
  // the stretch where the lane is off the track (its centre past the track's edge)
  let off0 = -1;
  let off1 = -1;
  for (let s = 0; s <= lane.length; s += STEP)
    if (lane.leftOfTrackAt(s) >= trackHalf(s) - 1) {
      if (off0 < 0) off0 = s;
      off1 = s;
    }
  if (off0 < 0 || off1 <= off0) return;
  const h = PIT_ASPHALT_HALF;
  sink.surface(Surface.Pit, [
    ...range(off0, off1, () => -h),
    ...range(off0, off1, () => h).reverse(),
  ]);
  sink.line(
    Paint.Line,
    range(off0, off1, () => -h + 0.2),
    0.2,
  );
  // entry and exit lines: the lane's track-side edge from where it leaves the middle of the track to where
  // it disappears behind the barrier (and the same backwards at the exit)
  const edge = (s: number): number => Math.min(lane.halfWidthAt(s), h) + 0.15;
  const visible = (s: number): boolean =>
    lane.leftOfTrackAt(s) >= LINE_FROM &&
    lane.leftOfTrackAt(s) - edge(s) < trackHalf(s) + BARRIER_SETBACK;
  let piece: Pt[] = [];
  const flush = (): void => {
    if (piece.length >= 2) sink.line(Paint.Line, piece, 0.25);
    piece = [];
  };
  for (let s = 0; s <= lane.length; s += STEP) {
    if (visible(s) && !lane.inLimitZone(s)) piece.push(at(s, edge(s)));
    else flush();
  }
  flush();
  // between the speed lines: lane divider, the two lines and the limit
  const from = lane.limitFrom;
  const to = lane.limitTo;
  sink.line(
    Paint.Line,
    range(from, to, () => PIT_DIVIDER),
    0.15,
  );
  for (const s of [from, to])
    quad(sink, at(s - 0.25, -h), at(s - 0.25, h), at(s + 0.25, h), at(s + 0.25, -h));
  const cell = 0.3;
  const centre = (PIT_DIVIDER + h) / 2;
  const left = centre - (numberColumns(SPEED_LIMIT) * cell) / 2;
  const first = from + 8;
  for (const g of numberCells(SPEED_LIMIT)) {
    const a1 = first + 5 * cell - g.row * cell;
    const o0 = left + g.col * cell;
    quad(sink, at(a1 - cell, o0), at(a1, o0), at(a1, o0 + cell), at(a1 - cell, o0 + cell));
  }
  for (const box of lane.boxes) paintBox(sink, lane, box.s, box.team);
}

/** One team box: an outline in the working lane, a line across where the front wheels stop, the team number. */
function paintBox(sink: GroundSink, lane: PitLane, s: number, team: number): void {
  const at = (ds: number, lateral: number): Pt => lane.pointAt(s + ds, BOX_LINE + lateral);
  const a = BOX_LENGTH / 2;
  const w = BOX_WIDTH / 2;
  sink.line(Paint.Line, [at(-a, -w), at(a, -w), at(a, w), at(-a, w), at(-a, -w)], BOX_STROKE, true);
  // the front wheel line
  sink.line(Paint.Line, [at(1.7, -w), at(1.7, w)], BOX_STROKE, true);
  // the number, read from the fast lane, behind the box
  const n = (team % PIT_TEAMS) + 1;
  const c = BOX_DIGIT;
  const cols = numberColumns(n);
  for (const g of numberCells(n)) {
    // read from the chase camera: columns across the lane (garage side first), rows against the racing direction
    const top = -a - 0.4 - g.row * c;
    const lat = -(cols * c) / 2 + g.col * c;
    quad(sink, at(top - c, lat), at(top, lat), at(top, lat + c), at(top - c, lat + c));
  }
}

function quad(sink: GroundSink, a: Pt, b: Pt, c: Pt, d: Pt): void {
  sink.fill(Paint.Line, [a, b, c, d]);
}
