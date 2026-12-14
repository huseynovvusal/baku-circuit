import { mulberry32 } from '@/core/rng';
import type { Track } from '../track';
import type { Pt, WorldFile } from '../types';
import { Paint, Surface, type GroundSink } from './kinds';

/** Carriageway width by OSM highway class, metres. Classes not listed are not drawn. */
const STREET_WIDTH: Readonly<Record<string, number>> = {
  trunk: 14,
  trunk_link: 8,
  primary: 12,
  primary_link: 7,
  secondary: 9,
  secondary_link: 6,
  tertiary: 7,
  residential: 6,
  living_street: 5,
  service: 4,
};
/** Pedestrian streets and squares get stone paving, not asphalt. */
const PROMENADE_WIDTH: Readonly<Record<string, number>> = { pedestrian: 6 };

/**
 * City streets: the asphalt, broken centre lines, zebra crossings where a side street meets the circuit,
 * and the odd manhole cover. Pedestrian streets become paved promenades.
 */
export function addStreetPaint(sink: GroundSink, roads: WorldFile['roads'], track: Track): void {
  const rng = mulberry32(4242);
  for (const r of roads) {
    const walk = PROMENADE_WIDTH[r.kind];
    if (walk !== undefined) {
      sink.surface(Surface.Promenade, r.pts, walk);
      continue;
    }
    const w = STREET_WIDTH[r.kind];
    if (w === undefined) continue;
    sink.surface(Surface.Street, r.pts, w);
    if (w >= 7) addDashes(sink, r.pts);
    if (w >= 6) {
      addCrossing(sink, r.pts, w, track, false);
      addCrossing(sink, r.pts, w, track, true);
    }
    addManholes(sink, r.pts, w, rng);
  }
}

/** Broken centre line of a city street: 3 m dashes, 6 m gaps, measured along the whole street. */
function addDashes(sink: GroundSink, pts: readonly Pt[]): void {
  walkAlong(pts, 9, (p, ux, uy, room) => {
    if (room < 3) return;
    sink.line(
      Paint.StreetDash,
      [
        [p[0], p[1]],
        [p[0] + ux * 3, p[1] + uy * 3],
      ],
      0.15,
      true,
    );
  });
}

function addManholes(sink: GroundSink, pts: readonly Pt[], w: number, rng: () => number): void {
  walkAlong(pts, 23, (p, ux, uy) => {
    if (rng() > 0.3) return;
    const side = (rng() * 2 - 1) * (w / 2 - 1.2);
    sink.fill(Paint.Manhole, circle(p[0] - uy * side, p[1] + ux * side, 0.36, 12));
  });
}

/**
 * A zebra crossing across a side street a few metres before it meets the circuit. Streets that run along the
 * circuit (the circuit's own carriageway and its twin) are skipped by their angle.
 */
function addCrossing(
  sink: GroundSink,
  pts: readonly Pt[],
  w: number,
  track: Track,
  atEnd: boolean,
): void {
  const ordered = atEnd ? [...pts].reverse() : pts;
  const e = ordered[0];
  const f = ordered[1];
  if (!e || !f) return;
  const hit = track.locate(e[0], e[1]);
  const half = track.widthAt(hit.d) / 2;
  if (Math.abs(hit.offset) > half + 3) return;
  const len = Math.hypot(f[0] - e[0], f[1] - e[1]);
  if (len < 1e-6) return;
  const ux = (f[0] - e[0]) / len;
  const uy = (f[1] - e[1]) / len;
  const h = track.headingAt(hit.d);
  if (Math.abs(ux * Math.cos(h) + uy * Math.sin(h)) > 0.6) return;
  const along = half + 4.5;
  if (along + 2 > len) return;
  const cx = e[0] + ux * along;
  const cy = e[1] + uy * along;
  const back = track.locate(cx, cy, hit.index);
  if (Math.abs(back.offset) < track.widthAt(back.d) / 2 + 2) return;
  // stripes run with the street, side by side across it
  for (let s = -w / 2 + 0.6; s + 0.5 <= w / 2 - 0.4; s += 1) {
    const q = (a: number, b: number): Pt => [cx + ux * a - uy * b, cy + uy * a + ux * b];
    sink.fill(Paint.Zebra, [q(-1.5, s), q(1.5, s), q(1.5, s + 0.5), q(-1.5, s + 0.5)]);
  }
}

/**
 * Calls fn at points every `every` metres along a polyline, phase measured from its start, with the
 * direction of travel and how much of the current segment is left.
 */
function walkAlong(
  pts: readonly Pt[],
  every: number,
  fn: (p: Pt, ux: number, uy: number, room: number) => void,
): void {
  let along = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    for (let s = Math.ceil(along / every) * every - along; s < len; s += every)
      fn([a[0] + ux * s, a[1] + uy * s], ux, uy, len - s);
    along += len;
  }
}

export function circle(x: number, y: number, r: number, n: number): Pt[] {
  return Array.from({ length: n }, (_, k): Pt => {
    const a = (k / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r];
  });
}
