import { BASTION_LENGTH_M, WALL_THICKNESS_M } from '../oldCityWall';
import type { PropId } from '../propSpecs';
import { GATE_BAY_M } from './cityGate';

/**
 * Where the İçərişəhər (Old City) fortress wall stands, and the wall pieces that build it. Pure data and
 * geometry, no canvas.
 *
 * World metres, x east, y south (the projection of track.json). The line runs anticlockwise round the Old
 * City as seen on the map: from the north-east end by the castle section (T9) west along Sabir park, round
 * the north-west corner and south along İstiqlaliyyət street to the Philharmonic garden. The outer face of
 * the wall is on the right of that direction (north, then west), which is +y of every piece.
 *
 * Sources: the north stretch, its towers and the Double Gates come from OSM ways 1502989778 and
 * 1502989779 (the wall drawn as a thin building, towers as small bumps, the gate as a notch). OSM has no
 * wall further on; that part follows Kiçik Qala street, which runs along the inside of the wall, 11 m
 * further out (the distance the mapped stretch keeps from it), except by the city hall (İcra Hakimiyyəti),
 * whose east wing stands closer: there the wall runs half way between the two. Towers there are spaced like the mapped
 * ones, about 28 m. One place was moved: the north-east corner by T10 stands 2.6 m further in, so the wall
 * keeps clear of the track (the OSM street line of the track runs a little too close there). Houses inside
 * the walls are built against them, so the town side of the wall may touch the mapped houses.
 */

type Pt = readonly [number, number];

export const FORTRESS_LINE: readonly Pt[] = [
  // OSM stretch, north-east end by T9, then west along Sabir park
  [-504.0, 41.5],
  [-512.5, 37.6],
  [-522.6, 27.6],
  [-594.0, 25.6],
  [-613.3, 25.6],
  [-642.5, 32.3],
  [-667.0, 45.4],
  [-691.5, 58.6],
  [-717.4, 68.6],
  [-739.0, 77.4],
  // estimated: Kiçik Qala street moved out by 11 m
  [-750.9, 95.4],
  [-788.2, 118.9],
  [-808.6, 135.1],
  [-842.8, 171.3],
  [-867.2, 194.7],
  [-890.0, 204.5],
  [-901.5, 213.0],
  [-905.0, 232.0],
  [-917.0, 262.0],
  [-934.6, 309.0],
  [-935.9, 323.0],
  [-931.8, 343.0],
  [-926.8, 374.0],
  [-921.8, 393.9],
  [-909.7, 471.4],
  [-901.3, 494.9],
];

/** Tower positions (they are snapped onto the line). The mapped ones first, then the estimated stretch. */
export const FORTRESS_TOWERS: readonly Pt[] = [
  [-584.6, 25.6],
  [-613.3, 25.6],
  [-642.5, 32.3],
  [-667.0, 45.4],
  [-691.5, 58.6],
  [-717.4, 68.6],
  [-733.4, 75.1],
  [-766.0, 105.0],
  [-790.0, 120.5],
  [-818.0, 145.0],
  [-842.8, 171.3],
  [-867.2, 194.7],
  [-909.5, 247.0],
  [-926.0, 280.0],
  [-934.6, 309.0],
  [-931.8, 343.0],
  [-926.8, 374.0],
  [-918.0, 418.0],
  [-913.0, 446.0],
  [-909.7, 471.4],
];

/** Middle of the Double Gates (Qoşa Qala qapısı): the notch in OSM way 1502989778, facing north to T11. */
export const DOUBLE_GATES: Pt = [-569.7, 25.6];
const GATE_BAYS = 2;

export type FortressProp = Extract<
  PropId,
  'cityWall' | 'cityWallShort' | 'cityWallTower' | 'cityGate'
>;

export interface FortressPiece {
  readonly prop: FortressProp;
  readonly x: number;
  readonly y: number;
  /** model x along the wall, model +y (the outer face) to the outside */
  readonly angle: number;
}

/** The two piece lengths of plain wall, metres (cityWall and cityWallShort). */
const LONG = 8;
const SHORT = 4;
/** A bend sharper than this gets the outer corner closed by stretching the two runs into it, radians. */
const BEND = 0.05;

interface Station {
  /** metres along the line */
  readonly s: number;
  readonly x: number;
  readonly y: number;
  /** direction of the line there, radians */
  readonly angle: number;
}

/** The line measured: cumulative distance at every vertex. */
function measure(line: readonly Pt[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    if (!a || !b) continue;
    out.push((out[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return out;
}

function segmentAt(cum: readonly number[], s: number): number {
  let i = 0;
  while (i < cum.length - 2 && (cum[i + 1] ?? 0) < s) i++;
  return i;
}

/** The point and direction at a distance along the line. */
export function stationAt(line: readonly Pt[], cum: readonly number[], s: number): Station {
  const i = segmentAt(cum, s);
  const a = line[i] ?? [0, 0];
  const b = line[i + 1] ?? a;
  const len = (cum[i + 1] ?? 0) - (cum[i] ?? 0) || 1;
  const t = (s - (cum[i] ?? 0)) / len;
  return {
    s,
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  };
}

/** Distance along the line of the point on it nearest to p. */
export function project(line: readonly Pt[], cum: readonly number[], p: Pt): number {
  let best = Infinity;
  let at = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (!a || !b) continue;
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey)),
    );
    const d = Math.hypot(a[0] + ex * t - p[0], a[1] + ey * t - p[1]);
    if (d < best) {
      best = d;
      at = (cum[i] ?? 0) + t * Math.hypot(ex, ey);
    }
  }
  return at;
}

/**
 * Plain wall pieces covering one straight stretch from s0 to s1 (metres along a single segment). Pieces are
 * laid end to end; when the stretch is not a whole number of short pieces, the joints overlap a little.
 */
function fillStraight(
  line: readonly Pt[],
  cum: readonly number[],
  s0: number,
  s1: number,
  out: FortressPiece[],
): void {
  const length = s1 - s0;
  if (length < 0.5) return;
  const units = Math.max(1, Math.ceil(length / SHORT - 0.05));
  const sizes: number[] = [];
  for (let i = 0; i < Math.floor(units / 2); i++) sizes.push(LONG);
  // an odd short piece goes in the middle, where an uneven joint shows least
  if (units % 2 === 1) sizes.splice(Math.floor(sizes.length / 2), 0, SHORT);
  const total = units * SHORT;
  const overlap = sizes.length > 1 ? (total - length) / (sizes.length - 1) : 0;
  let cursor = sizes.length > 1 ? s0 : s0 - (total - length) / 2;
  const mid = stationAt(line, cum, (s0 + s1) / 2);
  for (const size of sizes) {
    const st = stationAt(line, cum, cursor + size / 2);
    out.push({
      prop: size === LONG ? 'cityWall' : 'cityWallShort',
      x: st.x,
      y: st.y,
      angle: mid.angle,
    });
    cursor += size - overlap;
  }
}

/** How far a run of wall has to reach past a vertex so the outer corner of a bend is closed, metres. */
function bendReach(line: readonly Pt[], i: number): number {
  const a = line[i - 1];
  const b = line[i];
  const c = line[i + 1];
  if (!a || !b || !c) return 0;
  const t0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const t1 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  const turn = Math.abs(Math.atan2(Math.sin(t1 - t0), Math.cos(t1 - t0)));
  if (turn < BEND) return 0;
  return Math.min(WALL_THICKNESS_M, (WALL_THICKNESS_M / 2) * Math.tan(turn / 2));
}

/**
 * Lay the wall: towers and gate bays where they stand, plain pieces in between, broken at every vertex of
 * the line so each piece lies along its own segment. Pure.
 */
export function layFortress(
  line: readonly Pt[] = FORTRESS_LINE,
  towers: readonly Pt[] = FORTRESS_TOWERS,
  gate: Pt | null = DOUBLE_GATES,
): FortressPiece[] {
  const cum = measure(line);
  const end = cum[cum.length - 1] ?? 0;
  const out: FortressPiece[] = [];
  /** stretches of line taken by towers and the gate: [from, to] metres along the line */
  const taken: [number, number][] = [];
  for (const t of towers) {
    const s = project(line, cum, t);
    const st = stationAt(line, cum, s);
    // a tower on a bend lies along the chord across it, half way between the two directions
    const a = stationAt(line, cum, s - BASTION_LENGTH_M / 2);
    const b = stationAt(line, cum, s + BASTION_LENGTH_M / 2);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    out.push({ prop: 'cityWallTower', x: st.x, y: st.y, angle });
    taken.push([s - BASTION_LENGTH_M / 2, s + BASTION_LENGTH_M / 2]);
  }
  if (gate) {
    const s = project(line, cum, gate);
    const half = (GATE_BAYS * GATE_BAY_M) / 2;
    for (let k = 0; k < GATE_BAYS; k++) {
      const st = stationAt(line, cum, s - half + (k + 0.5) * GATE_BAY_M);
      out.push({ prop: 'cityGate', x: st.x, y: st.y, angle: st.angle });
    }
    taken.push([s - half, s + half]);
  }
  taken.sort((a, b) => a[0] - b[0]);
  // free stretches between the taken ones, each cut at the vertices it crosses
  let from = 0;
  const free: [number, number][] = [];
  for (const [a, b] of taken) {
    if (a > from) free.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < end) free.push([from, end]);
  for (const [a, b] of free) {
    let s0 = a;
    for (let i = 1; i < cum.length - 1; i++) {
      const v = cum[i] ?? 0;
      if (v <= a || v >= b) continue;
      const reach = bendReach(line, i);
      fillStraight(line, cum, s0, v + reach, out);
      s0 = v - reach;
    }
    fillStraight(line, cum, s0, b, out);
  }
  return out;
}
