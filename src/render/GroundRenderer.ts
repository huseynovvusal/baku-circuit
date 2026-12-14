import { GROUND_PX_PER_M, type GroundPlan, type ShapeLayer } from '@/world/GroundPlan';
import { makeSurface, type Surface as Canvas } from './canvas';
import type { FollowCamera } from './FollowCamera';
import { CS, Q, QS, S, TilePainter } from './ground/TilePainter';
import type { TileReply, TileRequest } from './ground/tileProtocol';
import { SQUASH } from './projection';

/** Most tiles kept unless the caller asks for more; 768 tiles of 130 x 130 x 4 bytes = 52 MB. */
const MAX_TILES = 768;
/** Milliseconds of tile building allowed per frame when the caller gives a normal budget. */
const FRAME_MS = 3;
/** Tiles asked of one worker at a time: few, so a new priority (a turn, a jump) is served soon. */
const PER_WORKER = 3;
/** Workers painting tiles, when the machine has the cores for them. */
const WORKERS = 2;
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
  /** full tiles painted on the main thread */
  builds: number;
  totalMs: number;
  maxMs: number;
  /** full tiles painted by the workers */
  workerBuilds: number;
  /** coarse stand-ins drawn because a full tile on screen was not ready in time */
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

/**
 * Keys of the tiles within `radiusM` of a list of points (metres, x y pairs), in the order of the points:
 * the first point's tiles first. Each tile once.
 */
export function tilesAlong(points: readonly number[], radiusM: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  const tileM = CS / GROUND_PX_PER_M;
  const r = radiusM / tileM;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const px = (points[i] ?? 0) / tileM;
    const py = (points[i + 1] ?? 0) / tileM;
    for (let cy = Math.floor(py - r); cy <= Math.floor(py + r); cy++)
      for (let cx = Math.floor(px - r); cx <= Math.floor(px + r); cx++) {
        // distance from the point to the nearest point of the tile, in tiles
        const dx = Math.max(cx - px, 0, px - cx - 1);
        const dy = Math.max(cy - py, 0, py - cy - 1);
        if (dx * dx + dy * dy > r * r) continue;
        const key = tileKey(cx, cy);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(key);
      }
  }
  return out;
}

function tileKey(cx: number, cy: number): number {
  return (cx + 32768) * 65536 + (cy + 32768);
}

const keyX = (key: number): number => Math.floor(key / 65536) - 32768;
const keyY = (key: number): number => (key % 65536) - 32768;

export interface GroundRendererOptions {
  /** paint tiles in workers as well (default: when the page can start them) */
  readonly worker?: boolean;
}

/**
 * Paints the ground as a cache of small textured tiles at full detail. A tile is rasterised once from the
 * GroundPlan (surfaces, paint, rubber), textured pixel by pixel, and then only drawn with the camera transform.
 * A worker paints the tiles ahead of time: the ones on screen first, then the tiles along a route the caller
 * names (the lap ahead of the player, see `want`), then a ring round the screen. Tiles on screen that are
 * still missing are built on this thread within a time budget per frame, and past the budget a cheap coarse
 * stand-in is drawn, so the ground never has a hole. Skid marks are stamped straight into the tiles.
 */
export class GroundRenderer {
  readonly stats: GroundStats = {
    builds: 0,
    totalMs: 0,
    maxMs: 0,
    workerBuilds: 0,
    coarseBuilds: 0,
    coarseMs: 0,
  };
  /** most tiles kept; raise it to hold a longer route (recordings) */
  capacity = MAX_TILES;
  private readonly tiles = new Map<number, Tile>();
  private readonly painter: TilePainter;
  private readonly workers: Worker[] = [];
  /** tiles asked of a worker and not back yet, with the worker's index */
  private readonly inflight = new Map<number, number>();
  private readonly load: number[] = [];
  /** tiles the worker should paint, most wanted first; rebuilt every frame */
  private queue: number[] = [];
  /** tiles along the caller's route, nearest first */
  private route: number[] = [];
  private frame = 0;
  /** screen centre on the ground last frame, ground pixels, to prefetch in the direction of travel */
  private lastX = NaN;
  private lastY = NaN;

  constructor(plan: GroundPlan, options: GroundRendererOptions = {}) {
    this.painter = new TilePainter(plan);
    if ((options.worker ?? true) && typeof Worker !== 'undefined') {
      const cores = typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency;
      const n = Math.max(1, Math.min(WORKERS, cores - 2));
      for (let i = 0; i < n; i++) this.startWorker(plan);
    }
  }

  /**
   * Ask for the tiles within `radiusM` of a list of points (metres, x y pairs), nearest first: they are
   * painted ahead of time and kept while they stay wanted. Replaces the previous route.
   */
  want(points: readonly number[], radiusM: number): void {
    this.route = tilesAlong(points, radiusM);
  }

  /** How many tiles of the current route are not built yet. */
  get routeMissing(): number {
    let n = 0;
    for (const key of this.route) if (!this.full(key)) n++;
    return n;
  }

  /**
   * Build tiles of the route for about `budgetMs` on this thread and keep the worker busy with the rest
   * (loading screens). Returns how many route tiles are still missing.
   */
  pump(budgetMs: number): number {
    this.frame++;
    const started = performance.now();
    for (const key of this.route) this.touch(key);
    this.queue = this.route.slice();
    this.feed();
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (performance.now() - started >= budgetMs) break;
      // from the far end, so this thread and the worker do not paint the same tile
      const key = this.queue[i];
      if (key === undefined || this.full(key) || this.inflight.has(key)) continue;
      this.install(key, this.build(keyX(key), keyY(key)));
    }
    return this.routeMissing;
  }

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
    const ring: [number, number][] = [];
    const upgrade: number[] = [];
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
        const key = tileKey(cx, cy);
        let tile = this.tiles.get(key);
        if (out > reach) {
          const behind =
            moving && ((cx + 0.5) * CS - wcx) * mvx + ((cy + 0.5) * CS - wcy) * mvy < 0;
          if (tile) tile.lastUsed = this.frame;
          if ((!tile || tile.coarse) && !behind) ring.push([out, key]);
          continue;
        }
        const action = tileAction(tile ? (tile.coarse ? 'coarse' : 'full') : 'none', mayBuild());
        if (action === 'build') {
          left--;
          built++;
          tile = this.install(key, this.build(cx, cy));
        } else if (action === 'coarse') {
          tile = this.install(key, this.buildCoarse(cx, cy));
        }
        if (!tile) continue;
        if (tile.coarse) upgrade.push(key);
        tile.lastUsed = this.frame;
        ctx.drawImage(tile.surface.canvas, tile.x0, tile.y0, tile.size, tile.size);
      }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = smooth;
    for (const key of this.route) this.touch(key);
    ring.sort((p, q) => p[0] - q[0]);
    // the worker's list: coarse tiles on screen, the route, then the ring round the screen
    this.queue = upgrade.concat(
      this.route,
      ring.map((r) => r[1]),
    );
    if (this.workers.length > 0) this.feed();
    else
      // no worker: with time to spare, build the nearest tiles of the list on this thread
      for (const key of this.queue) {
        if (left <= 0 || performance.now() - started >= FRAME_MS) break;
        if (this.full(key)) continue;
        left--;
        this.install(key, this.build(keyX(key), keyY(key)));
      }
    if (this.tiles.size > this.capacity) this.trim(this.capacity - 32);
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
        const tile = this.tiles.get(tileKey(cx, cy));
        if (!tile) continue;
        if (!tile.coarse) this.mark(tile, m);
        else if (tile.marks.length < MAX_MARKS) tile.marks.push(m);
      }
  }

  /** Number of tiles in the cache and their memory in bytes (coarse tiles counted at full size, an upper bound). */
  get cacheSize(): { tiles: number; bytes: number } {
    return { tiles: this.tiles.size, bytes: this.tiles.size * S * S * 4 };
  }

  private full(key: number): boolean {
    const t = this.tiles.get(key);
    return t !== undefined && !t.coarse;
  }

  private touch(key: number): void {
    const t = this.tiles.get(key);
    if (t) t.lastUsed = this.frame;
  }

  /** Put a tile in the cache; a full tile replacing a coarse one gets the marks the coarse one kept. */
  private install(key: number, tile: Tile): Tile {
    const old = this.tiles.get(key);
    if (old?.coarse && !tile.coarse) for (const m of old.marks) this.mark(tile, m);
    this.tiles.set(key, tile);
    return tile;
  }

  private mark(tile: Tile, m: Mark): void {
    tile.surface.ctx.fillStyle = m.colour;
    tile.surface.ctx.fillRect(m.px - tile.x0, m.py - tile.y0, m.size, m.size);
  }

  /** Send the workers the most wanted tiles they do not have yet, up to PER_WORKER each at a time. */
  private feed(): void {
    const workers = this.workers;
    if (workers.length === 0) return;
    let i = 0;
    for (const key of this.queue) {
      if (this.full(key) || this.inflight.has(key)) continue;
      // the least busy worker
      let w = -1;
      for (let k = 0; k < workers.length; k++)
        if (
          (this.load[k] ?? 0) < PER_WORKER &&
          (w < 0 || (this.load[k] ?? 0) < (this.load[w] ?? 0))
        )
          w = k;
      if (w < 0) return;
      this.inflight.set(key, w);
      this.load[w] = (this.load[w] ?? 0) + 1;
      const request: TileRequest = { type: 'tile', cx: keyX(key), cy: keyY(key) };
      workers[w]?.postMessage(request);
      if (++i > 64) return;
    }
  }

  private startWorker(plan: GroundPlan): void {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./ground/tileWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      return;
    }
    const shapes = (layers: readonly ShapeLayer[]): ShapeLayer['shapes'][] =>
      layers.map((l) => l.shapes);
    const layers: TileRequest = {
      type: 'layers',
      surfaces: shapes(plan.surfaces),
      paints: shapes(plan.paints),
      rubber: plan.rubberLayer.shapes,
    };
    worker.postMessage(layers);
    worker.onmessage = (e: MessageEvent<TileReply>) => {
      this.receive(e.data);
    };
    // workers that cannot start leave the work to this thread
    worker.onerror = () => {
      for (const w of this.workers) w.terminate();
      this.workers.length = 0;
      this.inflight.clear();
    };
    this.workers.push(worker);
    this.load.push(0);
  }

  private receive({ cx, cy, pixels }: TileReply): void {
    const key = tileKey(cx, cy);
    const w = this.inflight.get(key);
    if (w !== undefined) this.load[w] = Math.max(0, (this.load[w] ?? 0) - 1);
    this.inflight.delete(key);
    if (!this.full(key)) {
      const surface = makeSurface(S, S, true);
      surface.ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), S, S), 0, 0);
      this.install(key, {
        surface,
        x0: cx * CS - 1,
        y0: cy * CS - 1,
        size: S,
        coarse: false,
        marks: [],
        lastUsed: this.frame,
      });
      this.stats.workerBuilds++;
    }
    this.feed();
  }

  private build(cx: number, cy: number): Tile {
    const t0 = performance.now();
    const pixels = this.painter.paint(cx, cy);
    const surface = makeSurface(S, S, true);
    surface.ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), S, S), 0, 0);
    const ms = performance.now() - t0;
    this.stats.builds++;
    this.stats.totalMs += ms;
    this.stats.maxMs = Math.max(this.stats.maxMs, ms);
    const x0 = cx * CS - 1;
    const y0 = cy * CS - 1;
    return { surface, x0, y0, size: S, coarse: false, marks: [], lastUsed: this.frame };
  }

  private buildCoarse(cx: number, cy: number): Tile {
    const t0 = performance.now();
    const pixels = this.painter.paintCoarse(cx, cy);
    const surface = makeSurface(QS, QS, true);
    surface.ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), QS, QS), 0, 0);
    this.stats.coarseBuilds++;
    this.stats.coarseMs += performance.now() - t0;
    const x0 = cx * CS - Q;
    const y0 = cy * CS - Q;
    return { surface, x0, y0, size: QS * Q, coarse: true, marks: [], lastUsed: this.frame };
  }

  private trim(max: number): void {
    const old = [...this.tiles.entries()]
      .filter(([, t]) => t.lastUsed < this.frame)
      .sort((p, q) => p[1].lastUsed - q[1].lastUsed);
    for (const [key] of old.slice(0, this.tiles.size - max)) this.tiles.delete(key);
  }
}
