import type { BakedSprite } from './BakedSprite';
import type { FollowCamera } from './FollowCamera';
import type { SceneItem, SceneLayer, ScreenBox } from './Scene';

/** Where something stands: metres and radians. */
export interface PropPlacement {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
}

/** One placed object and the sprite it is drawn with. */
class Prop<T extends PropPlacement> implements SceneItem {
  depth = 0;
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  private sprite: BakedSprite | null = null;

  constructor(
    readonly at: T,
    private readonly resolve: (p: T) => BakedSprite,
  ) {}

  /** The sprite is looked up on first use, so models are only built for what comes into view. */
  get look(): BakedSprite {
    this.sprite ??= this.resolve(this.at);
    return this.sprite;
  }

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    const { x, y } = this.at;
    this.look.draw(
      ctx,
      Math.round(cam.screenX(x, y)),
      Math.round(cam.screenY(x, y)),
      this.screenAngle(cam),
    );
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    const { x, y } = this.at;
    this.look.drawShadow(
      ctx,
      Math.round(cam.screenX(x, y)),
      Math.round(cam.screenY(x, y)),
      this.screenAngle(cam),
    );
  }

  /** Round things that do not follow the view keep the side they show, whatever way the camera turns. */
  private screenAngle(cam: FollowCamera): number {
    return this.look.followsView ? this.at.angle + cam.phi : this.at.angle;
  }
}

/** Grid cell size, metres. */
const CELL = 24;
/** Tall things below the bottom edge still reach into the picture: look this far past the screen, metres. */
const MARGIN = 46;

/** Draws fixed objects (barriers, trees, lamps, signs, landmarks) from a list of placements. */
export class PropLayer<T extends PropPlacement> implements SceneLayer {
  private readonly cells = new Map<number, Prop<T>[]>();

  /** @param resolve gives the sprite for a placement; called once per placement, when it is first seen */
  constructor(placements: readonly T[], resolve: (p: T) => BakedSprite) {
    for (const at of placements) {
      const key = PropLayer.key(Math.floor(at.x / CELL), Math.floor(at.y / CELL));
      const prop = new Prop(at, resolve);
      const list = this.cells.get(key);
      if (list) list.push(prop);
      else this.cells.set(key, [prop]);
    }
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    // world bounding box of the screen
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [sx, sy] of [
      [0, 0],
      [width, 0],
      [0, height],
      [width, height],
    ] as const) {
      const [wx, wy] = cam.toWorld(sx, sy);
      x0 = Math.min(x0, wx);
      y0 = Math.min(y0, wy);
      x1 = Math.max(x1, wx);
      y1 = Math.max(y1, wy);
    }
    for (let cy = Math.floor((y0 - MARGIN) / CELL); cy <= Math.floor((y1 + MARGIN) / CELL); cy++)
      for (
        let cx = Math.floor((x0 - MARGIN) / CELL);
        cx <= Math.floor((x1 + MARGIN) / CELL);
        cx++
      ) {
        const list = this.cells.get(PropLayer.key(cx, cy));
        if (!list) continue;
        for (const prop of list) {
          const sx = cam.screenX(prop.at.x, prop.at.y);
          const sy = cam.screenY(prop.at.x, prop.at.y);
          const look = prop.look;
          if (
            sx < -look.reachX ||
            sx > width + look.reachX ||
            sy < -8 ||
            sy > height + look.reachUp
          )
            continue;
          prop.depth = sy;
          const b = prop.box;
          b.x0 = sx - look.reachX;
          b.x1 = sx + look.reachX;
          b.y0 = sy - look.reachUp;
          b.y1 = sy + look.reachDown;
          out.push(prop);
        }
      }
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
