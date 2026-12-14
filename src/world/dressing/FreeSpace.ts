import { distanceToPolyline, PolygonIndex } from '../PolygonIndex';
import type { Track } from '../track';
import { BARRIER_SETBACK } from '../TrackWalls';
import type { Building, Pt, WorldFile } from '../types';

/** A straight strip of ground: a segment and how far either side of it the strip reaches. */
interface Strip {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

/** "Is this point on any of these strips?" with a grid of cells. */
export class StripIndex {
  private readonly cells = new Map<number, Strip[]>();

  constructor(private readonly cell = 16) {}

  add(a: Pt, b: Pt, r: number): void {
    const s: Strip = { ax: a[0], ay: a[1], bx: b[0], by: b[1], r };
    const c = this.cell;
    for (
      let cy = Math.floor((Math.min(s.ay, s.by) - r) / c);
      cy <= Math.floor((Math.max(s.ay, s.by) + r) / c);
      cy++
    )
      for (
        let cx = Math.floor((Math.min(s.ax, s.bx) - r) / c);
        cx <= Math.floor((Math.max(s.ax, s.bx) + r) / c);
        cx++
      ) {
        const key = cellKey(cx, cy);
        const list = this.cells.get(key);
        if (list) list.push(s);
        else this.cells.set(key, [s]);
      }
  }

  addLine(line: readonly Pt[], r: number, closed = false): void {
    const n = line.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = line[i];
      const b = line[(i + 1) % n];
      if (a && b) this.add(a, b, r);
    }
  }

  contains(x: number, y: number): boolean {
    const list = this.cells.get(cellKey(Math.floor(x / this.cell), Math.floor(y / this.cell)));
    if (!list) return false;
    for (const s of list) {
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len2 = dx * dx + dy * dy;
      const t =
        len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - s.ax) * dx + (y - s.ay) * dy) / len2));
      const ex = x - s.ax - dx * t;
      const ey = y - s.ay - dy * t;
      if (ex * ex + ey * ey < s.r * s.r) return true;
    }
    return false;
  }
}

/** An oriented rectangle on the ground: centre, direction of the long side, full length and depth. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly length: number;
  readonly depth: number;
}

/** Footprints already taken by placed objects, so that two things never stand in one place. */
export class Occupancy {
  private readonly cells = new Map<number, Rect[]>();
  private readonly cell = 16;

  add(r: Rect): void {
    this.forCells(r, (key) => {
      const list = this.cells.get(key);
      if (list) list.push(r);
      else this.cells.set(key, [r]);
    });
  }

  overlaps(r: Rect): boolean {
    let hit = false;
    this.forCells(r, (key) => {
      if (hit) return;
      const list = this.cells.get(key);
      if (list?.some((o) => rectsOverlap(o, r))) hit = true;
    });
    return hit;
  }

  private forCells(r: Rect, f: (key: number) => void): void {
    const reach = Math.hypot(r.length, r.depth) / 2;
    const c = this.cell;
    for (let cy = Math.floor((r.y - reach) / c); cy <= Math.floor((r.y + reach) / c); cy++)
      for (let cx = Math.floor((r.x - reach) / c); cx <= Math.floor((r.x + reach) / c); cx++)
        f(cellKey(cx, cy));
  }
}

/** Two footprints may share this much of an edge (rounding, pieces laid end to end round a bend), metres. */
const TOUCH = 0.15;

/** Separating-axis test of two oriented rectangles. */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  for (const r of [a, b])
    for (const axis of [r.angle, r.angle + Math.PI / 2]) {
      const ux = Math.cos(axis);
      const uy = Math.sin(axis);
      const [a0, a1] = project(a, ux, uy);
      const [b0, b1] = project(b, ux, uy);
      if (a1 <= b0 + TOUCH || b1 <= a0 + TOUCH) return false;
    }
  return true;
}

function project(r: Rect, ux: number, uy: number): [number, number] {
  const c = r.x * ux + r.y * uy;
  const ex =
    (Math.abs(Math.cos(r.angle) * ux + Math.sin(r.angle) * uy) * r.length) / 2 +
    (Math.abs(-Math.sin(r.angle) * ux + Math.cos(r.angle) * uy) * r.depth) / 2;
  return [c - ex, c + ex];
}

/** What a footprint may not stand on. */
export interface Avoid {
  /** other streets (closed or not, a stand does not stand across one); default true */
  readonly roads?: boolean;
  /** the pit lane; default true */
  readonly pitLane?: boolean;
}

/** Half widths of the streets by OSM kind, metres. Pedestrian streets and paths are open ground. */
const ROAD_HALF_WIDTH: Readonly<Record<string, number>> = {
  trunk: 8,
  primary: 7,
  secondary: 6,
  tertiary: 5,
  trunk_link: 4,
  primary_link: 4,
  secondary_link: 3.5,
  residential: 3.5,
  living_street: 3,
  service: 2.5,
};

/** Trees keep this far from the edge of the asphalt, metres. */
const VERGE = 2.6;
const COAST_CELL = 10;

/** Half width of the pit lane, metres (fast lane and working lane). */
export const PIT_LANE_HALF_WIDTH = 5;

/**
 * Where there is room beside the track. Built from the map: buildings, the sea and other water, the streets
 * that are not part of the lap, the track itself (with its barriers) and the pit lane. Also keeps the
 * footprints of everything placed so far.
 */
export class FreeSpace {
  readonly buildings: PolygonIndex;
  readonly water: PolygonIndex;
  readonly parks: PolygonIndex;
  readonly occupied = new Occupancy();
  private readonly trackStrip = new StripIndex();
  private readonly pitStrip = new StripIndex();
  private readonly roadStrip = new StripIndex();
  /** the asphalt and a wider margin: where tree trunks do not stand */
  private readonly verge = new StripIndex();
  private readonly coastCache = new Map<number, number>();

  /**
   * @param replaced map buildings that a dressing model stands in place of (the mapped pit building): they
   *   are not obstacles
   */
  constructor(
    readonly track: Track,
    readonly world: WorldFile,
    replaced: ReadonlySet<Building> = new Set(),
  ) {
    this.buildings = new PolygonIndex(
      world.buildings.filter((b) => !replaced.has(b)).map((b) => b.poly),
    );
    this.water = new PolygonIndex([...world.sea, ...world.water]);
    this.parks = new PolygonIndex(world.parks);
    // the asphalt, the barrier blocks and a little room for the fence that leans over
    const n = track.points.length;
    for (let i = 0; i < n; i++) {
      const a = track.points[i];
      const b = track.points[(i + 1) % n];
      if (!a || !b) continue;
      const half = track.widthAt(i * track.step) / 2;
      this.trackStrip.add(a, b, half + BARRIER_SETBACK + 0.6);
      this.verge.add(a, b, half + VERGE);
    }
    this.pitStrip.addLine(track.pitLane, PIT_LANE_HALF_WIDTH + 0.5);
    for (const road of world.roads) {
      const r = ROAD_HALF_WIDTH[road.kind];
      if (r === undefined) continue;
      // the pieces of a street that run under the lap are the track, not another road
      for (let i = 0; i + 1 < road.pts.length; i++) {
        const a = road.pts[i];
        const b = road.pts[i + 1];
        if (!a || !b) continue;
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if ([a, b, mid].filter((p) => this.trackStrip.contains(p[0], p[1])).length >= 2) continue;
        this.roadStrip.add(a, b, r);
      }
    }
  }

  /** True on the asphalt of the lap or its barriers. */
  onTrack(x: number, y: number): boolean {
    return this.trackStrip.contains(x, y);
  }

  /** True within VERGE metres of the asphalt: the barrier, the fence and the pavement right behind it. */
  onVerge(x: number, y: number): boolean {
    return this.verge.contains(x, y);
  }

  /**
   * Distance to the shore, metres, measured from the middle of a 10 m cell (good to about 7 m). Cached:
   * the coastline is long and many points ask.
   */
  coastDistance(x: number, y: number): number {
    const cx = Math.floor(x / COAST_CELL);
    const cy = Math.floor(y / COAST_CELL);
    const key = cellKey(cx, cy);
    let dist = this.coastCache.get(key);
    if (dist === undefined) {
      const px = (cx + 0.5) * COAST_CELL;
      const py = (cy + 0.5) * COAST_CELL;
      dist = Infinity;
      for (const line of this.world.coastline)
        dist = Math.min(dist, distanceToPolyline(px, py, line));
      this.coastCache.set(key, dist);
    }
    return dist;
  }

  onPitLane(x: number, y: number): boolean {
    return this.pitStrip.contains(x, y);
  }

  onRoad(x: number, y: number): boolean {
    return this.roadStrip.contains(x, y);
  }

  inBuilding(x: number, y: number): boolean {
    return this.buildings.contains(x, y);
  }

  inWater(x: number, y: number): boolean {
    return this.water.contains(x, y);
  }

  inPark(x: number, y: number): boolean {
    return this.parks.contains(x, y);
  }

  /** Can something stand on this point? */
  freeAt(x: number, y: number, avoid: Avoid = {}): boolean {
    if (
      this.buildings.contains(x, y) ||
      this.water.contains(x, y) ||
      this.trackStrip.contains(x, y)
    )
      return false;
    if ((avoid.pitLane ?? true) && this.pitStrip.contains(x, y)) return false;
    if ((avoid.roads ?? true) && this.roadStrip.contains(x, y)) return false;
    return true;
  }

  /** Is the whole footprint on open ground and not taken? Checked on a grid of points about `step` apart. */
  rectFree(r: Rect, avoid: Avoid = {}, step = 1.5): boolean {
    if (this.occupied.overlaps(r)) return false;
    const nu = Math.max(1, Math.ceil(r.length / step));
    const nv = Math.max(1, Math.ceil(r.depth / step));
    const cx = Math.cos(r.angle);
    const cy = Math.sin(r.angle);
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const u = (i / nu - 0.5) * r.length;
        const v = (j / nv - 0.5) * r.depth;
        if (!this.freeAt(r.x + cx * u - cy * v, r.y + cy * u + cx * v, avoid)) return false;
      }
    return true;
  }

  /** Take a footprint if it is free; true if it was taken. */
  claim(r: Rect, avoid: Avoid = {}): boolean {
    if (!this.rectFree(r, avoid)) return false;
    this.occupied.add(r);
    return true;
  }

  /**
   * How deep the open ground reaches behind the barrier at a lap distance, metres, counted from `start`
   * metres beyond the edge of the asphalt, up to `max`.
   * @param side +1 right of the racing direction, -1 left
   */
  depthBehind(d: number, side: 1 | -1, start: number, max: number, avoid: Avoid = {}): number {
    const edge = this.track.widthAt(d) / 2;
    for (let k = 0; k <= max; k += 1) {
      const p = this.track.pointBeside(d, side * (edge + start + k));
      if (!this.freeAt(p[0], p[1], avoid) || this.occupied.overlaps(pointRect(p))) return k;
    }
    return max;
  }
}

function pointRect(p: Pt): Rect {
  return { x: p[0], y: p[1], angle: 0, length: 0.2, depth: 0.2 };
}

function cellKey(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768);
}
