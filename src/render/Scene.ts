import type { FollowCamera } from './FollowCamera';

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
    shadows.clearRect(0, 0, width, height);
    for (const it of items) it.drawShadow?.(shadows, cam);
    ctx.globalAlpha = 0.3;
    ctx.drawImage(shadows.canvas, 0, 0);
    ctx.globalAlpha = 1;
    for (const it of items) it.draw(ctx, cam);
  }
}
