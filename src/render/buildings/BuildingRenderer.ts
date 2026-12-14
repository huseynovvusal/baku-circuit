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
  /** How see-through a building in front of a car gets: 0 gone, 1 solid. */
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
  private bytes = 0;
  private frame = 0;
  /** how many buildings were handed to the scene in the last frame */
  visible = 0;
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
   * World positions (metres) that must stay visible, usually the cars. A building that stands between one
   * of them and the viewer fades until the point shows through. Call it every frame before the scene is
   * drawn; the list is read during `collect` and is not kept beyond the next call.
   */
  setReveal(points: readonly RevealPoint[]): void {
    this.reveal = points;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const view = this.view;
    view.update(cam, width, height);
    const frame = ++this.frame;
    this.visible = 0;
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
    if ((frame & 63) === 0 && this.bytes > this.budget) this.trim();
  }

  private consider(b: Building, out: SceneItem[]): void {
    const view = this.view;
    const sx = view.screenX(b.cx, b.cy);
    const sy = view.screenY(b.cx, b.cy);
    const r = b.radius * PX_PER_M;
    const lift = b.maxZ * PX_PER_M;
    if (
      sx + r + lift * SHADOW_DX < 0 ||
      sx - r > view.width ||
      sy + r + lift * SHADOW_DY < 0 ||
      sy - r - lift > view.height
    )
      return;
    b.place(view);
    if (b.textureBytes === 0) {
      this.bytes += b.bake();
      this.baked.push(b);
    }
    this.fade(b);
    b.usedFrame = this.frame;
    this.visible++;
    b.collect(view, out);
  }

  /** Move the building's opacity towards solid or see-through; jump there when it has just come into view. */
  private fade(b: Building): void {
    let target = 1;
    for (const p of this.reveal)
      if (b.covers(p.x, p.y, this.view)) {
        target = this.revealAlpha;
        break;
      }
    if (b.usedFrame !== this.frame - 1) b.alpha = target;
    else if (Math.abs(target - b.alpha) < 0.02) b.alpha = target;
    else b.alpha += (target - b.alpha) * 0.25;
  }

  /** Drop the textures of the buildings that have been out of view the longest. */
  private trim(): void {
    const baked = this.baked;
    baked.sort((p, q) => q.usedFrame - p.usedFrame);
    while (this.bytes > this.budget * 0.75) {
      const b = baked[baked.length - 1];
      if (!b || b.usedFrame === this.frame) break;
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
