import type { Building as RawBuilding } from '@/world/types';
import type { FollowCamera } from '../FollowCamera';
import { SHADOW_DX, SHADOW_DY } from '../projection';
import type { SceneItem, SceneLayer } from '../Scene';
import { PX_PER_M } from '@/core/units';
import { Building } from './Building';
import { PrismPainter } from './PrismPainter';
import { ViewFrame } from './ViewFrame';

export interface RevealPoint {
  readonly x: number;
  readonly y: number;
}

export interface BuildingRendererOptions {
  /** Buildings with these names are left out (they are drawn by something else). */
  readonly skipNames?: readonly string[];
  /** Buildings with these map ids (such as "way/1502989778") are left out. */
  readonly skipIds?: readonly string[];
  /** Most memory the wall and roof images may take, bytes. */
  readonly textureBudget?: number;
  /** How see-through the upper part of a building in front of the followed car gets: 0 gone, 1 solid. */
  readonly revealAlpha?: number;
}

/** The Maiden Tower is a voxel model of its own. */
export const DEFAULT_SKIP_NAMES: readonly string[] = ['Qız Qalası'];

/** Grid cell size for finding buildings, metres. */
const GRID_M = 64;
/** Buildings up to this height are found through the grid; taller ones are checked one by one. */
const GRID_MAX_HEIGHT = 40;
/** A grid building just off screen can still reach in with its roof or its shadow: look this far, metres. */
const GRID_MARGIN = GRID_MAX_HEIGHT / 0.72 + 2;
const DEFAULT_BUDGET = 160 * 1024 * 1024;
/** Buildings this far outside the picture are painted ahead of time, a little each frame, metres. */
const PREFETCH_M = 24;
/** Most time one frame spends painting textures ahead of time, milliseconds. */
const PREFETCH_MS = 1;
/** Facade columns painted between two looks at the clock. */
const PREFETCH_TEXELS = 256;
/** A building keeps its textures at least this many frames after it was last seen. */
const KEEP_FRAMES = 240;

/** Above this the building is drawn solid, in its normal depth-sorted pieces. */
const SOLID_ALPHA = 0.995;
/**
 * A building in front of the followed car fades only from this far below the car's ground point (screen
 * metres) upwards, so the whole car shows: a car pointing straight down the screen reaches 2.8 m below it.
 */
const FADE_FROM_M = 3.2;
/** Below the faded part it turns solid again over this many screen metres, in FADE_STEPS bands. */
const FADE_BLEND_M = 2.4;
const FADE_STEPS = 4;

/**
 * One piece of a building that stands in front of the followed car: drawn see-through above a screen line
 * just below the car, solid below it with a short soft band in between, so only the upper part (the walls
 * and roof that hide the car) fades and the foot of the block stays on the ground.
 */
class FadedPiece implements SceneItem {
  piece: SceneItem = { depth: 0, draw: () => undefined };
  /** screen y where the solid part starts to fade, and the band height, pixels */
  cutY = 0;
  blend = 0;
  alpha = 1;

  get depth(): number {
    return this.piece.depth;
  }

  get box(): SceneItem['box'] {
    return this.piece.box;
  }

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    const h = ctx.canvas.height;
    const step = this.blend / FADE_STEPS;
    // from the bottom up: solid, the soft band, then the faded rest
    this.band(ctx, cam, this.cutY, h, 1);
    for (let k = 0; k < FADE_STEPS; k++) {
      const y1 = this.cutY - k * step;
      const t = (k + 1) / (FADE_STEPS + 1);
      this.band(ctx, cam, y1 - step, y1, 1 + (this.alpha - 1) * t);
    }
    this.band(ctx, cam, -1, this.cutY - this.blend, this.alpha);
  }

  private band(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    y0: number,
    y1: number,
    alpha: number,
  ): void {
    if (y1 <= y0) return;
    const box = this.piece.box;
    if (box && (box.y1 < y0 || box.y0 > y1)) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, y0, ctx.canvas.width, y1 - y0);
    ctx.clip();
    ctx.globalAlpha = alpha;
    this.piece.draw(ctx, cam);
    ctx.restore();
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.piece.drawShadow?.(ctx, cam);
  }
}

/** A clock for the paint-ahead budget; render code only, never the simulation. */
const now = (): number => performance.now();

/**
 * The buildings of the city as extruded footprints. Each building is drawn from textures painted once
 * (walls unrolled into a strip, the roof as a flat image); per frame only the visible ones are projected,
 * cut into depth-sorted pieces and handed to the scene.
 */
export class BuildingRenderer implements SceneLayer {
  private readonly painter = new PrismPainter();
  private readonly view = new ViewFrame();
  private readonly cells = new Map<number, Building[]>();
  private readonly tall: Building[] = [];
  /** buildings that hold textures */
  private readonly baked: Building[] = [];
  private readonly budget: number;
  private readonly revealAlpha: number;
  private reveal: readonly RevealPoint[] = [];
  /** opacity of the faded part of the buildings that stand, or stood a moment ago, in front of the car */
  private readonly faded = new Map<Building, number>();
  /** pieces handed out this frame for faded buildings, reused frame to frame */
  private readonly fadedPieces: FadedPiece[] = [];
  private fadedUsed = 0;
  /** screen y of the followed car's ground point this frame, and screen pixels per metre */
  private revealY = 0;
  private pxPerM = PX_PER_M;
  private bytes = 0;
  private frame = 0;
  private readonly ahead: Building[] = [];
  /** how many buildings were handed to the scene in the last frame */
  visible = 0;
  /** buildings that had to be painted in full because they came into view unpainted (since the start) */
  lateBakes = 0;
  readonly count: number;

  constructor(buildings: readonly RawBuilding[], options: BuildingRendererOptions = {}) {
    const skipNames = new Set(options.skipNames ?? DEFAULT_SKIP_NAMES);
    const skipIds = new Set(options.skipIds ?? []);
    this.budget = options.textureBudget ?? DEFAULT_BUDGET;
    this.revealAlpha = options.revealAlpha ?? 0.22;
    let count = 0;
    for (const raw of buildings) {
      if (raw.name !== null && skipNames.has(raw.name)) continue;
      if (raw.id !== null && skipIds.has(raw.id)) continue;
      const b = Building.from(raw, this.painter);
      if (!b) continue;
      count++;
      if (b.maxZ > GRID_MAX_HEIGHT) this.tall.push(b);
      else this.index(b);
    }
    this.count = count;
  }

  /**
   * World positions (metres) of the cars, the followed car first. Only the first one fades buildings: a
   * building that stands between it and the viewer turns see-through from just below the car upwards, and
   * stays solid below. The other cars are shown through buildings by their own ghost outline (CarLayer).
   * Call it every frame before the scene is drawn; the list is read during `collect` and is not kept beyond
   * the next call.
   */
  setReveal(points: readonly RevealPoint[]): void {
    this.reveal = points;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const view = this.view;
    view.update(cam, width, height);
    const frame = ++this.frame;
    this.visible = 0;
    this.fadedUsed = 0;
    const car = this.reveal[0];
    if (car) this.revealY = view.screenY(car.x, car.y);
    this.pxPerM = Math.hypot(view.a, view.b);
    // world bounding box of the screen
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      const sx = k & 1 ? width : 0;
      const sy = k & 2 ? height : 0;
      const wx = view.worldX(sx, sy);
      const wy = view.worldY(sx, sy);
      x0 = Math.min(x0, wx);
      y0 = Math.min(y0, wy);
      x1 = Math.max(x1, wx);
      y1 = Math.max(y1, wy);
    }
    const cx0 = Math.floor((x0 - GRID_MARGIN) / GRID_M);
    const cx1 = Math.floor((x1 + GRID_MARGIN) / GRID_M);
    const cy0 = Math.floor((y0 - GRID_MARGIN) / GRID_M);
    const cy1 = Math.floor((y1 + GRID_MARGIN) / GRID_M);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(BuildingRenderer.key(cx, cy));
        if (!list) continue;
        for (const b of list) {
          if (b.seenFrame === frame) continue;
          b.seenFrame = frame;
          this.consider(b, out);
        }
      }
    for (const b of this.tall) this.consider(b, out);
    this.paintAhead(x0, y0, x1, y1);
    if ((frame & 63) === 0 && this.bytes > this.budget) this.trim();
  }

  /**
   * Paint the textures of buildings just outside the picture, nearest first, for a bounded time each
   * frame, so a block that drives into view is ready and no frame has to paint a whole street at once.
   */
  private paintAhead(x0: number, y0: number, x1: number, y1: number): void {
    const frame = this.frame;
    const ahead = this.ahead;
    ahead.length = 0;
    const cx0 = Math.floor((x0 - GRID_MARGIN) / GRID_M);
    const cx1 = Math.floor((x1 + GRID_MARGIN) / GRID_M);
    const cy0 = Math.floor((y0 - GRID_MARGIN) / GRID_M);
    const cy1 = Math.floor((y1 + GRID_MARGIN) / GRID_M);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(BuildingRenderer.key(cx, cy));
        if (!list) continue;
        for (const b of list) {
          if (b.aheadFrame === frame) continue;
          b.aheadFrame = frame;
          if (!b.baked) ahead.push(b);
        }
      }
    for (const b of this.tall) if (b.usedFrame !== frame && !b.baked) ahead.push(b);
    if (ahead.length === 0) return;
    // keep only what would be on a screen grown by PREFETCH_M on every side, nearest to the picture first
    const pad = PREFETCH_M * PX_PER_M;
    let kept = 0;
    for (const b of ahead) {
      const gap = this.screenGap(b);
      if (gap > pad) continue;
      b.aheadGap = gap;
      ahead[kept++] = b;
    }
    ahead.length = kept;
    if (kept === 0) return;
    ahead.sort((p, q) => p.aheadGap - q.aheadGap);
    const start = now();
    for (const b of ahead) {
      if (b.textureBytes === 0) this.baked.push(b);
      // counts as seen, so the next trim does not throw away what was just painted
      b.usedFrame = Math.max(b.usedFrame, frame - 1);
      while (!b.baked) {
        this.bytes += b.bakeStep(PREFETCH_TEXELS);
        if (now() - start > PREFETCH_MS) return;
      }
    }
  }

  /**
   * Paint the textures of the buildings within `reachM` of a route (metres, x y pairs, nearest first), for
   * at most `budgetMs`, so the buildings along the lap ahead of a fast car are ready before they are seen.
   * Returns true when every one of them is painted.
   */
  paintAlong(points: readonly number[], reachM: number, budgetMs: number): boolean {
    const frame = this.frame;
    const start = now();
    const paint = (b: Building, x: number, y: number): boolean => {
      // a tall building reaches into the picture from further away: its roof is drawn higher up
      if (b.baked || Math.hypot(b.cx - x, b.cy - y) > reachM + b.radius + b.maxZ) return true;
      if (b.textureBytes === 0) this.baked.push(b);
      // counts as seen, so the next trim does not throw away what was just painted
      b.usedFrame = Math.max(b.usedFrame, frame - 1);
      while (!b.baked) {
        this.bytes += b.bakeStep(PREFETCH_TEXELS);
        if (now() - start > budgetMs) return false;
      }
      return true;
    };
    for (let i = 0; i + 1 < points.length; i += 2) {
      const x = points[i] ?? 0;
      const y = points[i + 1] ?? 0;
      const r = reachM + GRID_MAX_HEIGHT;
      for (let cy = Math.floor((y - r) / GRID_M); cy <= Math.floor((y + r) / GRID_M); cy++)
        for (let cx = Math.floor((x - r) / GRID_M); cx <= Math.floor((x + r) / GRID_M); cx++)
          for (const b of this.cells.get(BuildingRenderer.key(cx, cy)) ?? [])
            if (!paint(b, x, y)) return false;
      for (const b of this.tall) if (!paint(b, x, y)) return false;
    }
    return true;
  }

  /**
   * How far the building (with its roof and shadow) stays outside the picture, screen pixels; 0 or less
   * when some of it can be seen.
   */
  private screenGap(b: Building): number {
    const view = this.view;
    const sx = view.screenX(b.cx, b.cy);
    const sy = view.screenY(b.cx, b.cy);
    const r = b.radius * PX_PER_M;
    const lift = b.maxZ * PX_PER_M;
    return Math.max(
      -(sx + r + lift * SHADOW_DX),
      sx - r - view.width,
      -(sy + r + lift * SHADOW_DY),
      sy - r - lift - view.height,
    );
  }

  private consider(b: Building, out: SceneItem[]): void {
    if (this.screenGap(b) > 0) return;
    const view = this.view;
    b.place(view);
    if (!b.baked) {
      if (b.textureBytes === 0) this.baked.push(b);
      this.bytes += b.bake();
      this.lateBakes++;
    }
    const alpha = this.fade(b);
    b.usedFrame = this.frame;
    this.visible++;
    const first = out.length;
    b.collect(view, out);
    if (alpha < SOLID_ALPHA)
      for (let i = first; i < out.length; i++) out[i] = this.fadedPiece(out[i], alpha);
  }

  /**
   * Opacity of the building's upper part this frame: eased towards see-through while it stands in front of
   * the followed car and back to solid after; it jumps there when the building has just come into view.
   * Only buildings that are not solid are kept in the map, so the test costs one `covers` per building.
   */
  private fade(b: Building): number {
    const car = this.reveal[0];
    const target = car && b.covers(car.x, car.y, this.view) ? this.revealAlpha : 1;
    const was = this.faded.get(b);
    if (was === undefined && target === 1) return 1;
    let alpha = target;
    if (was !== undefined && b.usedFrame === this.frame - 1 && Math.abs(target - was) >= 0.02)
      alpha = was + (target - was) * 0.25;
    if (alpha >= SOLID_ALPHA) this.faded.delete(b);
    else this.faded.set(b, alpha);
    return alpha;
  }

  private fadedPiece(piece: SceneItem | undefined, alpha: number): FadedPiece {
    let f = this.fadedPieces[this.fadedUsed];
    if (!f) this.fadedPieces.push((f = new FadedPiece()));
    this.fadedUsed++;
    if (piece) f.piece = piece;
    f.alpha = alpha;
    f.blend = FADE_BLEND_M * this.pxPerM;
    f.cutY = this.revealY + FADE_FROM_M * this.pxPerM + f.blend;
    return f;
  }

  /** Drop the textures of the buildings that have been out of view the longest. */
  private trim(): void {
    const baked = this.baked;
    baked.sort((p, q) => q.usedFrame - p.usedFrame);
    while (this.bytes > this.budget * 0.75) {
      const b = baked[baked.length - 1];
      if (!b || b.usedFrame > this.frame - KEEP_FRAMES) break;
      this.bytes -= b.release();
      baked.pop();
    }
  }

  private index(b: Building): void {
    const cx0 = Math.floor((b.cx - b.radius) / GRID_M);
    const cx1 = Math.floor((b.cx + b.radius) / GRID_M);
    const cy0 = Math.floor((b.cy - b.radius) / GRID_M);
    const cy1 = Math.floor((b.cy + b.radius) / GRID_M);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const key = BuildingRenderer.key(cx, cy);
        const list = this.cells.get(key);
        if (list) list.push(b);
        else this.cells.set(key, [b]);
      }
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
