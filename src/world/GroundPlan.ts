import { PX_PER_M } from '@/core/units';
import { addStreetPaint } from './ground/streetPaint';
import { addTrackPaint, DEFAULT_RUNOFF_CORNERS } from './ground/trackPaint';
import type { Track } from './track';
import type { Pt, WorldFile } from './types';

/** Ground pixels per metre: the ground is painted at full detail, one texel per game pixel. */
export const GROUND_PX_PER_M = PX_PER_M;

/** What the ground is made of at a pixel. Later entries are painted over earlier ones. */
export const enum Surface {
  Paving = 0,
  Sea,
  Grass,
  Pool,
  Promenade,
  Street,
  Footprint,
  Pit,
  Track,
}
export const SURFACE_KINDS = 9;

/** Paint and fittings laid over a surface. 0 = none. Later entries are painted over earlier ones. */
export const enum Paint {
  None = 0,
  /** resurfaced rectangle of asphalt */
  Patch,
  /** worn lane dashes of the public road under the race surface */
  LaneFade,
  /** centre dashes of a city street */
  StreetDash,
  /** zebra crossing stripe */
  Zebra,
  Manhole,
  /** painted run-off: light blue base, red and white stripes, white chevrons */
  RunBlue,
  RunRed,
  RunWhite,
  /** white track paint: edge lines, start line, grid boxes and numbers, pit lines */
  Line,
  /** dark squares of the chequered finish band (over Line) */
  Chequer,
  KerbRed,
  KerbWhite,
}
export const PAINT_KINDS = 13;

/** A filled polygon or a stroked line, in ground pixels, with its bounding box. */
export interface GroundShape {
  readonly pts: Float32Array;
  /** 0 = filled polygon, otherwise the stroke width in pixels */
  readonly stroke: number;
  /** stroke caps: butt for dashes, round elsewhere */
  readonly butt: boolean;
  /** channel strength for additive layers (rubber), 1..255 */
  readonly weight: number;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A list of shapes with a coarse grid index, so a tile only looks at the shapes near it. */
export class ShapeLayer {
  readonly shapes: GroundShape[] = [];
  private readonly cells = new Map<number, GroundShape[]>();
  /** grid cell size, ground pixels (64 m) */
  static readonly CELL = 1024;

  add(s: GroundShape): void {
    this.shapes.push(s);
    const C = ShapeLayer.CELL;
    for (let cy = Math.floor(s.y0 / C); cy <= Math.floor(s.y1 / C); cy++)
      for (let cx = Math.floor(s.x0 / C); cx <= Math.floor(s.x1 / C); cx++) {
        const k = ShapeLayer.key(cx, cy);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(s);
      }
  }

  /** Shapes whose bounding box meets the rectangle, each once. */
  query(x0: number, y0: number, x1: number, y1: number): GroundShape[] {
    const C = ShapeLayer.CELL;
    const out: GroundShape[] = [];
    const seen = new Set<GroundShape>();
    for (let cy = Math.floor(y0 / C); cy <= Math.floor(y1 / C); cy++)
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++)
        for (const s of this.cells.get(ShapeLayer.key(cx, cy)) ?? []) {
          if (s.x1 < x0 || s.x0 > x1 || s.y1 < y0 || s.y0 > y1 || seen.has(s)) continue;
          seen.add(s);
          out.push(s);
        }
    return out;
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}

/** Where shape builders put their shapes, in metres. */
export interface GroundSink {
  fill(kind: Paint, pts: readonly Pt[]): void;
  line(kind: Paint, pts: readonly Pt[], widthMetres: number, butt?: boolean): void;
  surface(kind: Surface, pts: readonly Pt[], widthMetres?: number): void;
  /** a stroke of rubber laid down by tyres; weights add up, 255 = darkest */
  rubber(pts: readonly Pt[], widthMetres: number, weight: number): void;
}

export interface GroundPlanOptions {
  /** corner numbers with painted run-off areas on the outside (the big stops) */
  readonly runoffCorners?: readonly number[];
}

/**
 * Everything painted flat on the ground, as layers of shapes: the surfaces (sea, parks, streets, the race
 * track), the paint and fittings on top (lines, kerbs, run-off, grid, crossings, manholes) and the rubber the
 * cars leave on the racing line. The renderer rasterises the layers tile by tile.
 */
export class GroundPlan implements GroundSink {
  readonly surfaces: ShapeLayer[] = Array.from({ length: SURFACE_KINDS }, () => new ShapeLayer());
  readonly paints: ShapeLayer[] = Array.from({ length: PAINT_KINDS }, () => new ShapeLayer());
  readonly rubberLayer = new ShapeLayer();

  constructor(world: WorldFile, track: Track, options: GroundPlanOptions = {}) {
    for (const p of world.sea) this.surface(Surface.Sea, p);
    for (const p of world.parks) this.surface(Surface.Grass, p);
    for (const p of world.water) this.surface(Surface.Pool, p);
    addStreetPaint(this, world.roads, track);
    for (const b of world.buildings) this.surface(Surface.Footprint, b.poly);
    addTrackPaint(this, track, options.runoffCorners ?? DEFAULT_RUNOFF_CORNERS);
  }

  fill(kind: Paint, pts: readonly Pt[]): void {
    this.add(this.paints[kind], pts, 0, false, 255);
  }

  line(kind: Paint, pts: readonly Pt[], widthMetres: number, butt = false): void {
    this.add(this.paints[kind], pts, widthMetres * GROUND_PX_PER_M, butt, 255);
  }

  surface(kind: Surface, pts: readonly Pt[], widthMetres = 0): void {
    this.add(this.surfaces[kind], pts, widthMetres * GROUND_PX_PER_M, false, 255);
  }

  rubber(pts: readonly Pt[], widthMetres: number, weight: number): void {
    this.add(this.rubberLayer, pts, widthMetres * GROUND_PX_PER_M, false, weight);
  }

  private add(
    layer: ShapeLayer | undefined,
    pts: readonly Pt[],
    stroke: number,
    butt: boolean,
    weight: number,
  ): void {
    if (!layer || pts.length < 2) return;
    const flat = new Float32Array(pts.length * 2);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    pts.forEach((p, i) => {
      const x = p[0] * GROUND_PX_PER_M;
      const y = p[1] * GROUND_PX_PER_M;
      flat[i * 2] = x;
      flat[i * 2 + 1] = y;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    });
    const m = stroke / 2 + 1;
    layer.add({
      pts: flat,
      stroke,
      butt,
      weight: Math.max(1, Math.min(255, Math.round(weight))),
      x0: x0 - m,
      y0: y0 - m,
      x1: x1 + m,
      y1: y1 + m,
    });
  }
}
