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
const DBG = { holes: 0, frames: 0, ms: 0, holeFrames: 0 };

interface Tile {
  readonly surface: Canvas;
  readonly x0: number;
  readonly y0: number;
  lastUsed: number;
}

/** Tile building cost, for tuning. */
export interface GroundStats {
  builds: number;
  totalMs: number;
  maxMs: number;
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
  readonly stats: GroundStats = { builds: 0, totalMs: 0, maxMs: 0 };
  private readonly tiles = new Map<number, Tile>();
  private readonly raster = new LayerRaster(R);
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
   * regardless of time (frozen screenshots)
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
    const unlimited = budget > 64;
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
        if (!tile) {
          if (!mayBuild()) {
            DBG.holes++;
            ctx.fillStyle = '#ff00ff';
            ctx.fillRect(cx * CS, cy * CS, CS, CS);
            continue;
          }
          left--;
          built++;
          tile = this.build(cx, cy);
          this.tiles.set(key, tile);
        }
        tile.lastUsed = this.frame;
        ctx.drawImage(tile.surface.canvas, tile.x0, tile.y0);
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
    DBG.frames++;
    DBG.ms += performance.now() - started;
    document.documentElement.dataset.groundDbg = JSON.stringify(DBG);
  }

  /** Leave a mark on the ground at a world position (metres), size in game pixels. Only built tiles are marked. */
  stamp(x: number, y: number, sizePx: number, cssColour: string): void {
    const px = Math.round(x * GROUND_PX_PER_M - sizePx / 2);
    const py = Math.round(y * GROUND_PX_PER_M - sizePx / 2);
    const s = Math.max(1, Math.round(sizePx));
    // a mark on a tile border goes into every tile it touches (tiles overlap by a pixel)
    for (let cy = Math.floor((py - 1) / CS); cy <= Math.floor((py + s) / CS); cy++)
      for (let cx = Math.floor((px - 1) / CS); cx <= Math.floor((px + s) / CS); cx++) {
        const tile = this.tiles.get(GroundRenderer.key(cx, cy));
        if (!tile) continue;
        tile.surface.ctx.fillStyle = cssColour;
        tile.surface.ctx.fillRect(px - tile.x0, py - tile.y0, s, s);
      }
  }

  /** Number of tiles in the cache and their memory in bytes. */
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
    return { surface, x0, y0, lastUsed: this.frame };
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
