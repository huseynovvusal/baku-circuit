import type { FollowCamera } from './FollowCamera';

/** A screen rectangle in game pixels. */
export interface ScreenBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function boxesOverlap(a: Readonly<ScreenBox>, b: Readonly<ScreenBox>): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/**
 * One thing standing on the ground: a building, a tree, a barrier, a car. The scene sorts all items by
 * `depth` and draws them back to front, so nearer things cover farther ones.
 */
export interface SceneItem {
  /** screen y of the item's lowest ground point; a larger value is nearer to the viewer */
  depth: number;
  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void;
  /** Optional ground shadow, drawn in solid black on the shadow layer (blended at 30% afterwards). */
  drawShadow?(ctx: CanvasRenderingContext2D, cam: FollowCamera): void;
  /**
   * The screen area this item can paint this frame, set when it is collected. An item without one is
   * taken to cover anything drawn before it.
   */
  box?: ScreenBox;
  /**
   * Items that want to know whether something is drawn over them set this to false when collected; the
   * scene sets it to true when a later item may cover them.
   */
  covered?: boolean;
  /**
   * Items that may be drawn see-through (tall props: fences, trees) set this to false when collected; the
   * scene sets it to true when they stand in front of an item that asks about cover (a car). A faded item
   * does not count as cover, so the car needs no ghost there.
   */
  fade?: boolean;
}

/** A source of scene items (buildings, track-side props, cars...). */
export interface SceneLayer {
  /** Push every item that can be seen on a width x height screen. Set each item's `depth` before pushing. */
  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void;
}

/** Sorts and draws the items of all layers. */
export class Scene {
  private readonly layers: SceneLayer[] = [];
  private readonly items: SceneItem[] = [];

  add(layer: SceneLayer): this {
    this.layers.push(layer);
    return this;
  }

  /** @param shadows a cleared layer of the same size as the screen */
  draw(
    ctx: CanvasRenderingContext2D,
    shadows: CanvasRenderingContext2D,
    cam: FollowCamera,
    width: number,
    height: number,
  ): void {
    const items = this.items;
    items.length = 0;
    for (const layer of this.layers) layer.collect(cam, width, height, items);
    items.sort((p, q) => p.depth - q.depth);
    Scene.markCovered(items);
    shadows.clearRect(0, 0, width, height);
    for (const it of items) it.drawShadow?.(shadows, cam);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(shadows.canvas, 0, 0);
    ctx.globalAlpha = 1;
    for (const it of items) it.draw(ctx, cam);
  }

  /**
   * For every item that asks (`covered` defined), whether a later item in draw order that does not ask
   * itself may paint over it. A later item that can fade and overlaps it is marked to fade instead.
   */
  static markCovered(items: readonly SceneItem[]): void {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it?.covered === undefined) continue;
      const box = it.box;
      let covered = false;
      for (let j = i + 1; j < items.length; j++) {
        const later = items[j];
        // things that ask are see-through themselves (cars): they never count as cover
        if (!later || later.covered !== undefined) continue;
        const other = later.box;
        const over = !box || !other || boxesOverlap(box, other);
        if (!over) continue;
        if (later.fade !== undefined) later.fade = true;
        else covered = true;
      }
      it.covered = covered;
    }
  }
}
