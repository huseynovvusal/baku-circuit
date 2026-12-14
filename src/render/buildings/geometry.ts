import type { Pt } from '@/world/types';

/**
 * Pure footprint maths for the building renderer. No canvas here.
 *
 * A ring is a closed outline stored flat as x0, y0, x1, y1, ... without a closing duplicate. Rings are
 * always wound anticlockwise as seen on screen (x right, y down), so a wall that faces the viewer runs from
 * left to right on screen and the outside of an edge (ex, ey) is (-ey, ex).
 */
export type Ring = Float64Array;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A local frame: origin plus rotation. Buildings are stored turned so their longest wall runs along x. */
export interface Frame {
  readonly ox: number;
  readonly oy: number;
  readonly cos: number;
  readonly sin: number;
}

/** Shoelace area with y pointing down: negative for an anticlockwise ring. */
export function signedArea(ring: Ring): number {
  let sum = 0;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sum += at(ring, 2 * i) * at(ring, 2 * j + 1) - at(ring, 2 * j) * at(ring, 2 * i + 1);
  }
  return sum / 2;
}

/**
 * Clean up a raw polygon: drop the closing point and edges shorter than `minEdge`, wind it anticlockwise.
 * Returns null when nothing with an area is left.
 */
export function ringFromPoints(poly: readonly Pt[], minEdge = 0.05): Ring | null {
  const flat: number[] = [];
  for (const [x, y] of poly) {
    const k = flat.length;
    if (k >= 2 && Math.hypot(x - at(flat, k - 2), y - at(flat, k - 1)) < minEdge) continue;
    flat.push(x, y);
  }
  while (
    flat.length >= 4 &&
    Math.hypot(at(flat, 0) - at(flat, flat.length - 2), at(flat, 1) - at(flat, flat.length - 1)) <
      minEdge
  )
    flat.length -= 2;
  if (flat.length < 6) return null;
  const ring = Float64Array.from(flat);
  const area = signedArea(ring);
  if (Math.abs(area) < minEdge * minEdge) return null;
  return area > 0 ? reversed(ring) : ring;
}

function reversed(ring: Ring): Ring {
  const n = ring.length >> 1;
  const out = new Float64Array(ring.length);
  for (let i = 0; i < n; i++) {
    out[2 * i] = at(ring, 2 * (n - 1 - i));
    out[2 * i + 1] = at(ring, 2 * (n - 1 - i) + 1);
  }
  return out;
}

export function ringPerimeter(ring: Ring): number {
  let sum = 0;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) sum += edgeLength(ring, i);
  return sum;
}

export function edgeLength(ring: Ring, i: number): number {
  const n = ring.length >> 1;
  const j = (i + 1) % n;
  return Math.hypot(at(ring, 2 * j) - at(ring, 2 * i), at(ring, 2 * j + 1) - at(ring, 2 * i + 1));
}

export function ringBox(ring: Ring): Box {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (let i = 0; i < ring.length; i += 2) {
    box.x0 = Math.min(box.x0, at(ring, i));
    box.x1 = Math.max(box.x1, at(ring, i));
    box.y0 = Math.min(box.y0, at(ring, i + 1));
    box.y1 = Math.max(box.y1, at(ring, i + 1));
  }
  return box;
}

/** Area centroid. */
export function ringCentroid(ring: Ring): [number, number] {
  let cx = 0;
  let cy = 0;
  let sum = 0;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cross = at(ring, 2 * i) * at(ring, 2 * j + 1) - at(ring, 2 * j) * at(ring, 2 * i + 1);
    cx += (at(ring, 2 * i) + at(ring, 2 * j)) * cross;
    cy += (at(ring, 2 * i + 1) + at(ring, 2 * j + 1)) * cross;
    sum += cross;
  }
  return [cx / (3 * sum), cy / (3 * sum)];
}

/** Direction of the longest edge, radians. Most footprints are built square to it. */
export function longestEdgeAngle(ring: Ring): number {
  let best = -1;
  let angle = 0;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = at(ring, 2 * j) - at(ring, 2 * i);
    const ey = at(ring, 2 * j + 1) - at(ring, 2 * i + 1);
    const len = Math.hypot(ex, ey);
    if (len > best) {
      best = len;
      angle = Math.atan2(ey, ex);
    }
  }
  return angle;
}

export function makeFrame(ox: number, oy: number, angle: number): Frame {
  return { ox, oy, cos: Math.cos(angle), sin: Math.sin(angle) };
}

export function toLocalX(f: Frame, x: number, y: number): number {
  return f.cos * (x - f.ox) + f.sin * (y - f.oy);
}

export function toLocalY(f: Frame, x: number, y: number): number {
  return -f.sin * (x - f.ox) + f.cos * (y - f.oy);
}

/** A world ring expressed in a local frame. Turning does not change the winding. */
export function ringToLocal(ring: Ring, f: Frame): Ring {
  const out = new Float64Array(ring.length);
  for (let i = 0; i < ring.length; i += 2) {
    out[i] = toLocalX(f, at(ring, i), at(ring, i + 1));
    out[i + 1] = toLocalY(f, at(ring, i), at(ring, i + 1));
  }
  return out;
}

/** Shrink or stretch a ring about a point. */
export function scaleRing(ring: Ring, cx: number, cy: number, kx: number, ky = kx): Ring {
  const out = new Float64Array(ring.length);
  for (let i = 0; i < ring.length; i += 2) {
    out[i] = cx + (at(ring, i) - cx) * kx;
    out[i + 1] = cy + (at(ring, i + 1) - cy) * ky;
  }
  return out;
}

/** A regular polygon, wound like every other ring. */
export function circleRing(cx: number, cy: number, radius: number, sides: number): Ring {
  const out = new Float64Array(sides * 2);
  for (let i = 0; i < sides; i++) {
    const a = (-(i + 0.5) / sides) * Math.PI * 2;
    out[2 * i] = cx + Math.cos(a) * radius;
    out[2 * i + 1] = cy + Math.sin(a) * radius;
  }
  return out;
}

/** An axis-aligned rectangle as a ring. */
export function boxRing(x0: number, y0: number, x1: number, y1: number): Ring {
  return Float64Array.from([x0, y0, x0, y1, x1, y1, x1, y0]);
}

export function pointInRing(ring: Ring, x: number, y: number): boolean {
  let inside = false;
  const n = ring.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = at(ring, 2 * i);
    const ay = at(ring, 2 * i + 1);
    const bx = at(ring, 2 * j);
    const by = at(ring, 2 * j + 1);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

/** True when every corner of the rectangle lies inside the ring and no edge of the ring cuts through it. */
export function boxInRing(ring: Ring, x0: number, y0: number, x1: number, y1: number): boolean {
  if (
    !pointInRing(ring, x0, y0) ||
    !pointInRing(ring, x1, y0) ||
    !pointInRing(ring, x0, y1) ||
    !pointInRing(ring, x1, y1)
  )
    return false;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const px = at(ring, 2 * i);
    const py = at(ring, 2 * i + 1);
    if (px > x0 && px < x1 && py > y0 && py < y1) return false;
  }
  return true;
}

/**
 * Does a wall face the viewer? (ex, ey) is the edge of an anticlockwise ring, (viewX, viewY) the ground
 * direction from the scene towards the viewer, both in the same frame.
 */
export function edgeFacesViewer(ex: number, ey: number, viewX: number, viewY: number): boolean {
  return -ey * viewX + ex * viewY > 1e-9;
}

/** Number of brightness steps a wall can take. */
export const SHADE_LEVELS = 5;

/**
 * Brightness step of a wall from the direction it runs on screen (ground plane, y not squashed).
 * 0 is a wall turned to the light (which comes from the upper left), SHADE_LEVELS - 1 one turned away.
 */
export function wallShadeLevel(ex: number, ey: number): number {
  const len = Math.hypot(ex, ey);
  if (len === 0) return SHADE_LEVELS >> 1;
  const outwardX = -ey / len;
  return Math.round(((outwardX + 1) / 2) * (SHADE_LEVELS - 1));
}

/** Distance from a point to a segment. */
export function pointSegmentDistance(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

function segmentsCross(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0;
}

/**
 * Does the segment a-b come within `margin` of the ring or lie inside it? Used to find the buildings that
 * stand between a car and the viewer: a is the car, b the point where the top of the building would have to
 * be for the car to be just covered.
 */
export function segmentNearRing(
  ring: Ring,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  margin: number,
): boolean {
  if (pointInRing(ring, ax, ay) || pointInRing(ring, bx, by)) return true;
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const cx = at(ring, 2 * i);
    const cy = at(ring, 2 * i + 1);
    const dx = at(ring, 2 * j);
    const dy = at(ring, 2 * j + 1);
    if (segmentsCross(ax, ay, bx, by, cx, cy, dx, dy)) return true;
    if (margin <= 0) continue;
    if (
      pointSegmentDistance(ax, ay, cx, cy, dx, dy) <= margin ||
      pointSegmentDistance(bx, by, cx, cy, dx, dy) <= margin ||
      pointSegmentDistance(cx, cy, ax, ay, bx, by) <= margin
    )
      return true;
  }
  return false;
}

/** A stretch of one wall: edge index and where on the edge it starts and ends (0..1). */
export interface WallPiece {
  readonly edge: number;
  readonly t0: number;
  readonly t1: number;
}

/** One grid cell of a footprint: the wall pieces that run through it and a point that stands for it. */
export interface CellCut {
  readonly ix: number;
  readonly iy: number;
  readonly pieces: WallPiece[];
  /** a point inside the footprint part of the cell (or its centre) */
  readonly anchorX: number;
  readonly anchorY: number;
}

export interface CutGrid {
  readonly x0: number;
  readonly y0: number;
  /** cell size along x and y, metres */
  readonly cellX: number;
  readonly cellY: number;
  readonly nx: number;
  readonly ny: number;
}

/** A grid over a box with cells of about `target` metres that divide the box evenly. */
export function gridOver(box: Box, target: number): CutGrid {
  const nx = Math.max(1, Math.round((box.x1 - box.x0) / target));
  const ny = Math.max(1, Math.round((box.y1 - box.y0) / target));
  return {
    x0: box.x0,
    y0: box.y0,
    cellX: Math.max(1e-6, (box.x1 - box.x0) / nx),
    cellY: Math.max(1e-6, (box.y1 - box.y0) / ny),
    nx,
    ny,
  };
}

/**
 * Cut a footprint on a grid. Every wall is split where it crosses a grid line and each stretch goes to the
 * cell that holds its middle, so the pieces of all cells together are exactly the outline. Cells that lie
 * wholly inside come without pieces; cells outside are left out.
 */
export function cutRing(ring: Ring, grid: CutGrid): CellCut[] {
  const n = ring.length >> 1;
  const lists = new Map<number, WallPiece[]>();
  const cellOf = (v: number, origin: number, size: number, count: number): number =>
    Math.min(count - 1, Math.max(0, Math.floor((v - origin) / size)));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = at(ring, 2 * i);
    const ay = at(ring, 2 * i + 1);
    const bx = at(ring, 2 * j);
    const by = at(ring, 2 * j + 1);
    const ts = [0, 1];
    crossings(ax, bx, grid.x0, grid.cellX, grid.nx, ts);
    crossings(ay, by, grid.y0, grid.cellY, grid.ny, ts);
    ts.sort((p, q) => p - q);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = at(ts, k);
      const t1 = at(ts, k + 1);
      if (t1 - t0 < 1e-9) continue;
      const tm = (t0 + t1) / 2;
      const ix = cellOf(ax + (bx - ax) * tm, grid.x0, grid.cellX, grid.nx);
      const iy = cellOf(ay + (by - ay) * tm, grid.y0, grid.cellY, grid.ny);
      const key = iy * grid.nx + ix;
      const list = lists.get(key);
      const piece = { edge: i, t0, t1 };
      if (list) list.push(piece);
      else lists.set(key, [piece]);
    }
  }
  const cells: CellCut[] = [];
  for (let iy = 0; iy < grid.ny; iy++)
    for (let ix = 0; ix < grid.nx; ix++) {
      const pieces = lists.get(iy * grid.nx + ix) ?? [];
      const cx = grid.x0 + (ix + 0.5) * grid.cellX;
      const cy = grid.y0 + (iy + 0.5) * grid.cellY;
      if (pieces.length === 0) {
        if (pointInRing(ring, cx, cy)) cells.push({ ix, iy, pieces, anchorX: cx, anchorY: cy });
        continue;
      }
      const [anchorX, anchorY] = anchorOf(ring, grid, ix, iy, pieces);
      cells.push({ ix, iy, pieces, anchorX, anchorY });
    }
  return cells;
}

/** Add the places (0..1 along a-b) where a coordinate crosses the inner grid lines. */
function crossings(
  a: number,
  b: number,
  origin: number,
  cell: number,
  count: number,
  out: number[],
): void {
  if (a === b) return;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const first = Math.max(1, Math.ceil((lo - origin) / cell));
  const last = Math.min(count - 1, Math.floor((hi - origin) / cell));
  for (let k = first; k <= last; k++) {
    const t = (origin + k * cell - a) / (b - a);
    if (t > 0 && t < 1) out.push(t);
  }
}

/** Mean of the cell corners that lie inside the footprint and of the ends of its wall pieces. */
function anchorOf(
  ring: Ring,
  grid: CutGrid,
  ix: number,
  iy: number,
  pieces: readonly WallPiece[],
): [number, number] {
  const n = ring.length >> 1;
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (let k = 0; k < 4; k++) {
    const x = grid.x0 + (ix + (k & 1)) * grid.cellX;
    const y = grid.y0 + (iy + (k >> 1)) * grid.cellY;
    if (!pointInRing(ring, x, y)) continue;
    sx += x;
    sy += y;
    count++;
  }
  for (const p of pieces) {
    const j = (p.edge + 1) % n;
    const ax = at(ring, 2 * p.edge);
    const ay = at(ring, 2 * p.edge + 1);
    const bx = at(ring, 2 * j);
    const by = at(ring, 2 * j + 1);
    sx += ax + (bx - ax) * p.t0 + ax + (bx - ax) * p.t1;
    sy += ay + (by - ay) * p.t0 + ay + (by - ay) * p.t1;
    count += 2;
  }
  return [sx / count, sy / count];
}

/**
 * Sorting depth of one cell of a building. `baseY` holds the screen y of the footprint corners and `facing`
 * says, per edge, whether the wall is turned to the viewer (non-zero).
 *
 * A cell with a wall turned to the viewer takes the farthest point of that wall: whatever stands in front
 * of the wall has a larger screen y than the wall has anywhere, so it is drawn later. A cell without such a
 * wall only carries roof and takes the screen y of its anchor.
 */
export function cellDepth(
  pieces: readonly WallPiece[],
  facing: ArrayLike<number>,
  baseY: ArrayLike<number>,
  anchorScreenY: number,
): number {
  const n = baseY.length;
  let depth = Infinity;
  for (const p of pieces) {
    if (!facing[p.edge]) continue;
    const a = baseY[p.edge] ?? 0;
    const b = baseY[(p.edge + 1) % n] ?? 0;
    depth = Math.min(depth, a + (b - a) * p.t0, a + (b - a) * p.t1);
  }
  return depth === Infinity ? anchorScreenY : depth;
}

/** Is the ring convex? */
export function isConvex(ring: Ring): boolean {
  const n = ring.length >> 1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const k = (i + 2) % n;
    const cross =
      (at(ring, 2 * j) - at(ring, 2 * i)) * (at(ring, 2 * k + 1) - at(ring, 2 * j + 1)) -
      (at(ring, 2 * j + 1) - at(ring, 2 * i + 1)) * (at(ring, 2 * k) - at(ring, 2 * j));
    if (cross > 1e-9) return false;
  }
  return true;
}

/**
 * Points just inside the outward corners of a ring, `inset` metres along the bisector. Corners blunter than
 * `maxInterior` degrees are skipped. Returns x, y pairs.
 */
export function cornerPoints(ring: Ring, inset: number, maxInterior = 120): number[] {
  const n = ring.length >> 1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = (i + n - 1) % n;
    const j = (i + 1) % n;
    const px = at(ring, 2 * i);
    const py = at(ring, 2 * i + 1);
    let ux = at(ring, 2 * h) - px;
    let uy = at(ring, 2 * h + 1) - py;
    let vx = at(ring, 2 * j) - px;
    let vy = at(ring, 2 * j + 1) - py;
    const ul = Math.hypot(ux, uy);
    const vl = Math.hypot(vx, vy);
    if (ul < inset * 2 || vl < inset * 2) continue;
    ux /= ul;
    uy /= ul;
    vx /= vl;
    vy /= vl;
    // anticlockwise ring with y down: an outward corner turns the same way as the ring
    const cross = -ux * vy + uy * vx;
    if (cross >= 0) continue;
    const interior = (Math.acos(Math.min(1, Math.max(-1, ux * vx + uy * vy))) * 180) / Math.PI;
    if (interior > maxInterior) continue;
    const bx = ux + vx;
    const by = uy + vy;
    const bl = Math.hypot(bx, by);
    if (bl < 1e-6) continue;
    const reach = inset / Math.sin((interior * Math.PI) / 360);
    const x = px + (bx / bl) * reach;
    const y = py + (by / bl) * reach;
    if (pointInRing(ring, x, y)) out.push(x, y);
  }
  return out;
}

/** Typed arrays and number lists are read through this so a missing index reads as 0. */
function at(a: ArrayLike<number>, i: number): number {
  return a[i] ?? 0;
}
