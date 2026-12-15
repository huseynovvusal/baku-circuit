import type { BakedSprite } from './BakedSprite';
import type { FollowCamera } from './FollowCamera';
import type { SceneItem, SceneLayer, ScreenBox } from './Scene';

/** Where something stands: metres and radians. */
export interface PropPlacement {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  /**
   * Pieces of one structure (the modules of a grandstand, the bays of the pit building) share a group: they
   * fade together, so a long stand never shows a solid half next to a faded one.
   */
  readonly group?: number;
}

/** A prop that reaches this far above its foot (pixels) can hide a car: it fades when it stands in front of one. */
const FADE_TALLER_THAN = 28;
/** Opacity of a faded prop, and the seconds it takes to fade out or back in. */
const FADED_ALPHA = 0.4;
const FADE_SECONDS = 0.15;
/** A prop not drawn for this long starts at its target opacity when it is seen again: no fade on arrival. */
const FADE_STALE = 0.25;

/** Opacity eased from `alpha` towards `target` over `dt` seconds. Pure. */
export function easeFade(alpha: number, target: number, dt: number): number {
  const step = ((1 - FADED_ALPHA) * dt) / FADE_SECONDS;
  return alpha < target ? Math.min(target, alpha + step) : Math.max(target, alpha - step);
}

/** The frame a layer is collecting, shared by its props: tells this frame's fade marks from stale ones. */
interface FrameClock {
  frame: number;
}

/** One placed object and the sprite it is drawn with. */
class Prop<T extends PropPlacement> implements SceneItem {
  depth = 0;
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  fade: boolean | undefined = undefined;
  /** the frame it was last collected in */
  seen = -1;
  /** the other pieces of its structure, itself included; null when it stands alone */
  members: readonly Prop<T>[] | null = null;
  private alpha = 1;
  /** when it was last drawn, seconds */
  private drawnAt = -1;
  private sprite: BakedSprite | null = null;

  constructor(
    readonly at: T,
    private readonly resolve: (p: T) => BakedSprite,
    private readonly clock: FrameClock,
  ) {}

  /** The sprite is looked up on first use, so models are only built for what comes into view. */
  get look(): BakedSprite {
    this.sprite ??= this.resolve(this.at);
    return this.sprite;
  }

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    const { x, y } = this.at;
    const alpha = this.opacity();
    if (alpha < 1) ctx.globalAlpha = alpha;
    this.look.draw(
      ctx,
      Math.round(cam.screenX(x, y)),
      Math.round(cam.screenY(x, y)),
      this.screenAngle(cam),
    );
    if (alpha < 1) ctx.globalAlpha = 1;
  }

  /** Eases towards faded or solid, by the time since the last draw (the scene has no frame clock). */
  private opacity(): number {
    const target = this.fadesNow() ? FADED_ALPHA : 1;
    const now = performance.now() / 1000;
    const dt = now - this.drawnAt;
    const stale = this.drawnAt < 0 || dt > FADE_STALE;
    this.drawnAt = now;
    this.alpha = stale ? target : easeFade(this.alpha, target, dt);
    return this.alpha;
  }

  /** Faded when it or any piece of its structure in this frame's picture stands in front of a car. */
  private fadesNow(): boolean {
    if (this.fade === true) return true;
    if (!this.members) return false;
    const frame = this.clock.frame;
    return this.members.some((m) => m.seen === frame && m.fade === true);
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
  private readonly clock: FrameClock = { frame: 0 };

  /** @param resolve gives the sprite for a placement; called once per placement, when it is first seen */
  constructor(placements: readonly T[], resolve: (p: T) => BakedSprite) {
    const groups = new Map<number, Prop<T>[]>();
    for (const at of placements) {
      const key = PropLayer.key(Math.floor(at.x / CELL), Math.floor(at.y / CELL));
      const prop = new Prop(at, resolve, this.clock);
      const list = this.cells.get(key);
      if (list) list.push(prop);
      else this.cells.set(key, [prop]);
      if (at.group === undefined) continue;
      const members = groups.get(at.group);
      if (members) members.push(prop);
      else groups.set(at.group, [prop]);
    }
    for (const members of groups.values())
      if (members.length > 1) for (const prop of members) prop.members = members;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    const frame = ++this.clock.frame;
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
          prop.seen = frame;
          prop.fade = look.reachUp > FADE_TALLER_THAN ? false : undefined;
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
