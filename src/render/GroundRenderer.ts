import { GROUND_PX_PER_M, Paint, type GroundPlan, type Surface } from '@/world/GroundPlan';
import { makeSurface, type Surface as Canvas } from './canvas';
import type { FollowCamera } from './FollowCamera';
import { edgeField } from './ground/edgeField';
import { LayerRaster, rasteriseDensity, rasteriseKinds } from './ground/raster';
import { groundColour, type GroundPixel } from './GroundTexture';
import { SQUASH } from './projection';

/** Tile size in ground pixels (8 m). The ground is painted at full detail: one ground pixel = one game pixel. */
const CS = 128;
/** One pixel of overlap on every side hides the seams between rotated tiles. */
const S = CS + 2;
/** Extra pixels rasterised round a tile, so pixels near its edge still see their neighbours. */
const M = 8;
const R = CS + 2 * M;
/** How far edge effects (kerb stones, shore foam) look, pixels. */
const EDGE_CAP = M;
/** Most tiles kept; 256 tiles of 130 x 130 x 4 bytes = 17.3 MB. */
const MAX_TILES = 256;
/** Milliseconds of tile building allowed per frame when the caller gives a normal budget. */
const FRAME_MS = 3;
/**
 * Ground pixels per pixel of a coarse stand-in tile. At 2 it is hard to tell from the full tile in motion
 * and costs about 40 % of one (quarter resolution costs 25 % but breaks the edge lines into blobs).
 */
const Q = 2;
/** Coarse tile size in its own pixels, with one pixel (Q ground pixels) of overlap on every side. */
const QS = CS / Q + 2;
/** Skid marks kept for a coarse tile until its full version is built. */
const MAX_MARKS = 1024;

interface Mark {
  readonly px: number;
  readonly py: number;
  readonly size: number;
  readonly colour: string;
}

interface Tile {
  readonly surface: Canvas;
  readonly x0: number;
  readonly y0: number;
  /** drawn size in ground pixels (the canvas is smaller for a coarse tile) */
  readonly size: number;
  /** a cheap low-resolution stand-in, replaced by the full tile as soon as the budget allows */
  readonly coarse: boolean;
  /** skid marks made while the tile was coarse, put on its full version */
  readonly marks: Mark[];
  lastUsed: number;
}

/** Tile building cost, for tuning. */
export interface GroundStats {
  builds: number;
  totalMs: number;
  maxMs: number;
  /** coarse stand-ins drawn because a full tile on screen could not be built in time */
  coarseBuilds: number;
  coarseMs: number;
}

/** What to do with one tile that is on screen. */
export type TileAction = 'draw' | 'build' | 'coarse';

/**
 * The rule that keeps the ground free of holes: a full tile is drawn as it is; a missing or coarse one is
 * built in full while the frame budget lasts; a missing one past the budget gets a coarse stand-in, and a
 * coarse one past the budget is drawn as it is.
 */
export function tileAction(have: 'none' | 'coarse' | 'full', mayBuild: boolean): TileAction {
  if (have === 'full') return 'draw';
  if (mayBuild) return 'build';
  return have === 'none' ? 'coarse' : 'draw';
}

const isKerb = (p: number): boolean => p === Paint.KerbRed || p === Paint.KerbWhite;
/** Paint p ends next to a pixel with paint q (red and white kerb blocks count as one kerb). */
const endsAt = (p: number, q: number | undefined): boolean =>
  q !== p && !(isKerb(p) && isKerb(q ?? 0));

/**
 * Paints the ground as a cache of small textured tiles at full detail. A tile is rasterised once from the
 * GroundPlan (surfaces, paint, rubber), textured pixel by pixel, and then only drawn with the camera transform.
 * Tiles are built within a time budget per frame, the ones on screen first, then a ring round the screen so
 * the tiles a fast car drives into are usually ready. Skid marks are stamped straight into the tiles.
 */
export class GroundRenderer {
  readonly stats: GroundStats = { builds: 0, totalMs: 0, maxMs: 0, coarseBuilds: 0, coarseMs: 0 };
  private readonly tiles = new Map<number, Tile>();
  private readonly raster = new LayerRaster(R);
  private readonly coarseRaster = new LayerRaster(QS, 1 / Q);
  private readonly coarseSurface = new Uint8Array(QS * QS);
  private readonly coarsePaint = new Uint8Array(QS * QS);
  private readonly coarseRubber = new Uint8Array(QS * QS);
  private readonly surfaceMap = new Uint8Array(R * R);
  private readonly paintMap = new Uint8Array(R * R);
  private readonly rubberMap = new Uint8Array(R * R);
  private readonly dist = new Uint8Array(R * R);
  private readonly next = new Uint8Array(R * R);
  private readonly pixel: GroundPixel = {
    surface: 0 as Surface,
    paint: Paint.None,
    rubber: 0,
    dist: 0,
    next: 0 as Surface,
    paintEdge: false,
  };
  private frame = 0;
  /** screen centre on the ground last frame, ground pixels, to prefetch in the direction of travel */
  private lastX = NaN;
  private lastY = NaN;

  constructor(private readonly plan: GroundPlan) {}

  /**
   * @param budget how many missing tiles may be built this frame; above 64 every missing tile is built
   * regardless of time (frozen screenshots). The first frame also builds everything on screen. Past the
   * budget a tile on screen gets a coarse stand-in, so the ground never has a hole.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    W: number,
    H: number,
    budget: number,
  ): void {
    this.frame++;
    const started = performance.now();
    const unlimited = budget > 64 || this.tiles.size === 0;
    let left = budget;
    let built = 0;
    const mayBuild = (): boolean =>
      left > 0 && (unlimited || built < 2 || performance.now() - started < FRAME_MS);
    // position of the screen centre in ground pixels, and a radius that covers the whole screen
    const [cxm, cym] = cam.toWorld(W / 2, H / 2);
    const wcx = cxm * GROUND_PX_PER_M;
    const wcy = cym * GROUND_PX_PER_M;
    const vr = Math.hypot(W / 2, H / 2 / SQUASH) + CS * 2;
    const reach = CS * 0.75;
    const ahead = CS * 2;
    const prefetch: [number, number, number][] = [];
    const mvx = Number.isFinite(this.lastX) ? wcx - this.lastX : 0;
    const mvy = Number.isFinite(this.lastY) ? wcy - this.lastY : 0;
    this.lastX = wcx;
    this.lastY = wcy;
    const moving = Math.hypot(mvx, mvy) > 0.5;
    cam.applyGroundTransform(ctx, GROUND_PX_PER_M);
    // the tiles are drawn rotated at 1:1; nearest-neighbour sampling would make every straight line ragged
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    for (let cy = Math.floor((wcy - vr) / CS); cy <= Math.floor((wcy + vr) / CS); cy++)
      for (let cx = Math.floor((wcx - vr) / CS); cx <= Math.floor((wcx + vr) / CS); cx++) {
        const mx = ((cx + 0.5) * CS) / GROUND_PX_PER_M;
        const my = ((cy + 0.5) * CS) / GROUND_PX_PER_M;
        const sx = cam.screenX(mx, my);
        const sy = cam.screenY(mx, my);
        const out = Math.max(-sx, sx - W, -sy, sy - H);
        if (out > reach + ahead) continue;
        const key = GroundRenderer.key(cx, cy);
        let tile = this.tiles.get(key);
        if (out > reach) {
          const behind =
            moving && ((cx + 0.5) * CS - wcx) * mvx + ((cy + 0.5) * CS - wcy) * mvy < 0;
          if (tile) tile.lastUsed = this.frame;
          else if (!behind) prefetch.push([out, cx, cy]);
          continue;
        }
        const action = tileAction(tile ? (tile.coarse ? 'coarse' : 'full') : 'none', mayBuild());
        if (action === 'build') {
          left--;
          built++;
          const old = tile;
          tile = this.build(cx, cy);
          if (old) for (const m of old.marks) this.mark(tile, m);
          this.tiles.set(key, tile);
        } else if (action === 'coarse') {
          tile = this.buildCoarse(cx, cy);
          this.tiles.set(key, tile);
        }
        if (!tile) continue;
        tile.lastUsed = this.frame;
        ctx.drawImage(tile.surface.canvas, tile.x0, tile.y0, tile.size, tile.size);
      }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = smooth;
    // with time to spare, build the nearest tiles just off screen
    prefetch.sort((p, q) => p[0] - q[0]);
    for (const [, cx, cy] of prefetch) {
      if (left <= 0 || performance.now() - started >= FRAME_MS) break;
      left--;
      const tile = this.build(cx, cy);
      tile.lastUsed = this.frame;
      this.tiles.set(GroundRenderer.key(cx, cy), tile);
    }
    if (this.tiles.size > MAX_TILES) this.trim(MAX_TILES - 32);
  }

  /**
   * Leave a mark on the ground at a world position (metres), size in game pixels. Only built tiles are marked;
   * a coarse tile keeps the mark for its full version.
   */
  stamp(x: number, y: number, sizePx: number, cssColour: string): void {
    const px = Math.round(x * GROUND_PX_PER_M - sizePx / 2);
    const py = Math.round(y * GROUND_PX_PER_M - sizePx / 2);
    const m: Mark = { px, py, size: Math.max(1, Math.round(sizePx)), colour: cssColour };
    // a mark on a tile border goes into every tile it touches (tiles overlap by a pixel)
    for (let cy = Math.floor((py - 1) / CS); cy <= Math.floor((py + m.size) / CS); cy++)
      for (let cx = Math.floor((px - 1) / CS); cx <= Math.floor((px + m.size) / CS); cx++) {
        const tile = this.tiles.get(GroundRenderer.key(cx, cy));
        if (!tile) continue;
        if (!tile.coarse) this.mark(tile, m);
        else if (tile.marks.length < MAX_MARKS) tile.marks.push(m);
      }
  }

  private mark(tile: Tile, m: Mark): void {
    tile.surface.ctx.fillStyle = m.colour;
    tile.surface.ctx.fillRect(m.px - tile.x0, m.py - tile.y0, m.size, m.size);
  }

  /** Number of tiles in the cache and their memory in bytes (coarse tiles counted at full size, an upper bound). */
  get cacheSize(): { tiles: number; bytes: number } {
    return { tiles: this.tiles.size, bytes: this.tiles.size * S * S * 4 };
  }

  private build(cx: number, cy: number): Tile {
    const t0 = performance.now();
    const rx = cx * CS - M;
    const ry = cy * CS - M;
    rasteriseKinds(this.raster, rx, ry, this.plan.surfaces, this.surfaceMap);
    rasteriseKinds(this.raster, rx, ry, this.plan.paints, this.paintMap);
    rasteriseDensity(this.raster, rx, ry, this.plan.rubberLayer, this.rubberMap);
    edgeField(this.surfaceMap, R, EDGE_CAP, this.dist, this.next);
    const x0 = cx * CS - 1;
    const y0 = cy * CS - 1;
    const surface = makeSurface(S, S, true);
    const img = surface.ctx.createImageData(S, S);
    const out = new Uint32Array(img.data.buffer);
    const px = this.pixel;
    const paint = this.paintMap;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = (y + M - 1) * R + (x + M - 1);
        const p = paint[i] ?? 0;
        px.surface = (this.surfaceMap[i] ?? 0) as Surface;
        px.paint = p as Paint;
        px.rubber = this.rubberMap[i] ?? 0;
        px.dist = this.dist[i] ?? EDGE_CAP;
        px.next = (this.next[i] ?? 0) as Surface;
        px.paintEdge =
          p !== 0 &&
          (endsAt(p, paint[i - 1]) ||
            endsAt(p, paint[i + 1]) ||
            endsAt(p, paint[i - R]) ||
            endsAt(p, paint[i + R]));
        const c = groundColour(px, x0 + x, y0 + y);
        // ImageData is RGBA in memory: little-endian ABGR as a 32-bit word
        out[y * S + x] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
      }
    surface.ctx.putImageData(img, 0, 0);
    const ms = performance.now() - t0;
    this.stats.builds++;
    this.stats.totalMs += ms;
    this.stats.maxMs = Math.max(this.stats.maxMs, ms);
    return { surface, x0, y0, size: S, coarse: false, marks: [], lastUsed: this.frame };
  }

  /**
   * A cheap stand-in at half the resolution: the right surfaces, paint and rubber in their texture colours,
   * without surface outlines, kerb stone edges or shore foam (no edge field).
   */
  private buildCoarse(cx: number, cy: number): Tile {
    const t0 = performance.now();
    const x0 = cx * CS - Q;
    const y0 = cy * CS - Q;
    rasteriseKinds(this.coarseRaster, x0, y0, this.plan.surfaces, this.coarseSurface);
    rasteriseKinds(this.coarseRaster, x0, y0, this.plan.paints, this.coarsePaint);
    rasteriseDensity(this.coarseRaster, x0, y0, this.plan.rubberLayer, this.coarseRubber);
    const surface = makeSurface(QS, QS, true);
    const img = surface.ctx.createImageData(QS, QS);
    const out = new Uint32Array(img.data.buffer);
    const px = this.pixel;
    px.dist = EDGE_CAP;
    px.paintEdge = false;
    for (let y = 0; y < QS; y++)
      for (let x = 0; x < QS; x++) {
        const i = y * QS + x;
        px.surface = (this.coarseSurface[i] ?? 0) as Surface;
        px.next = px.surface;
        px.paint = (this.coarsePaint[i] ?? 0) as Paint;
        px.rubber = this.coarseRubber[i] ?? 0;
        // the block's first ground pixel: slab joints (every 8 pixels) still land on a block
        const c = groundColour(px, x0 + x * Q, y0 + y * Q);
        out[i] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
      }
    surface.ctx.putImageData(img, 0, 0);
    this.stats.coarseBuilds++;
    this.stats.coarseMs += performance.now() - t0;
    return { surface, x0, y0, size: QS * Q, coarse: true, marks: [], lastUsed: this.frame };
  }

  private trim(max: number): void {
    const old = [...this.tiles.entries()]
      .filter(([, t]) => t.lastUsed < this.frame)
      .sort((p, q) => p[1].lastUsed - q[1].lastUsed);
    for (const [key] of old.slice(0, this.tiles.size - max)) this.tiles.delete(key);
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
