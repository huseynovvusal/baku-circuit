import { angDiff } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { VoxelModel } from '@/voxel/VoxelModel';
import type { FollowCamera } from './FollowCamera';
import { LiveStack, type StackPose } from './LiveStack';
import { SQUASH } from './projection';
import type { SceneItem, SceneLayer, ScreenBox } from './Scene';

/** Where a car is drawn: a blend of two simulation steps. Metres and radians. */
export interface CarPose {
  x: number;
  y: number;
  heading: number;
  roll: number;
  pitch: number;
  lapDistance: number;
}

/** A car that moved further than this between two steps was put somewhere: do not slide it there. */
const TELEPORT_M = 6;
/** A lap distance that changed by more than this between two steps wrapped round the finish line. */
const LAP_WRAP_M = 100;

export function poseOf(car: Readonly<CarPose>, out: CarPose): CarPose {
  out.x = car.x;
  out.y = car.y;
  out.heading = car.heading;
  out.roll = car.roll;
  out.pitch = car.pitch;
  out.lapDistance = car.lapDistance;
  return out;
}

export function emptyPose(): CarPose {
  return { x: 0, y: 0, heading: 0, roll: 0, pitch: 0, lapDistance: 0 };
}

/**
 * The pose `alpha` (0..1) of the way from `prev` to `cur`. Pure. A jump (a reset, a teleport) is not
 * blended: the car is shown where it now is.
 */
export function blendPose(
  prev: Readonly<CarPose>,
  cur: Readonly<CarPose>,
  alpha: number,
  out: CarPose,
): CarPose {
  const dx = cur.x - prev.x;
  const dy = cur.y - prev.y;
  if (alpha >= 1 || dx * dx + dy * dy > TELEPORT_M * TELEPORT_M) return poseOf(cur, out);
  const t = Math.max(0, alpha);
  out.x = prev.x + dx * t;
  out.y = prev.y + dy * t;
  out.heading = prev.heading + angDiff(cur.heading, prev.heading) * t;
  out.roll = prev.roll + (cur.roll - prev.roll) * t;
  out.pitch = prev.pitch + (cur.pitch - prev.pitch) * t;
  const dd = cur.lapDistance - prev.lapDistance;
  out.lapDistance = Math.abs(dd) > LAP_WRAP_M ? cur.lapDistance : prev.lapDistance + dd * t;
  return out;
}

/** One car on screen: its simulation state plus the model to draw it with. */
class CarSprite implements SceneItem {
  depth = 0;
  /** set by the layer's collect: only cars on screen get a ghost */
  visible = false;
  /** set by the scene: something drawn later may hide part of this car */
  covered: boolean | undefined = false;
  readonly box: ScreenBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** the car as it was before the latest simulation step */
  private readonly prev: CarPose;
  /** what is drawn this frame */
  readonly shown: CarPose;

  constructor(
    readonly car: Car,
    private readonly model: VoxelModel,
    private readonly stack: LiveStack,
  ) {
    this.prev = poseOf(car, emptyPose());
    this.shown = poseOf(car, emptyPose());
  }

  capture(): void {
    poseOf(this.car, this.prev);
  }

  blend(alpha: number): void {
    blendPose(this.prev, this.car, alpha, this.shown);
  }

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.stack.draw(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.shown.heading + cam.phi,
      this.pose(true),
    );
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.stack.drawShadow(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.shown.heading + cam.phi,
      0,
    );
  }

  /** A faint copy on top of everything, so a car behind a building or a tree can still be followed. */
  drawGhost(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    ctx.globalAlpha = 0.3;
    // no outline here: the outline is four dark copies, which would dim the car underneath
    this.stack.draw(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.shown.heading + cam.phi,
      this.pose(false),
    );
    ctx.globalAlpha = 1;
  }

  /** Screen area the car can cover at (sx, sy), whatever way it faces. */
  fitBox(sx: number, sy: number): void {
    const { sw, sh, n } = this.model;
    const r = Math.hypot(sw, sh) / 2 + 2;
    const b = this.box;
    b.x0 = sx - r;
    b.x1 = sx + r;
    b.y0 = sy - r * SQUASH - n - 2;
    b.y1 = sy + r * SQUASH;
  }

  sx(cam: FollowCamera): number {
    return cam.screenX(this.shown.x, this.shown.y);
  }

  sy(cam: FollowCamera): number {
    return cam.screenY(this.shown.x, this.shown.y);
  }

  private pose(outline: boolean): StackPose {
    return { roll: this.shown.roll, pitch: this.shown.pitch, outline };
  }
}

/**
 * Draws the cars of a race into the scene. The simulation moves in fixed steps that do not line up with
 * screen frames, so every car is drawn between its last two steps (see `capture` and `blend`).
 */
export class CarLayer implements SceneLayer {
  private readonly sprites: CarSprite[] = [];

  /** @param maxRadius half the diagonal of the largest car model, in pixels */
  constructor(
    private readonly maxRadius: number,
    private readonly maxSlices: number,
  ) {}

  add(car: Car, model: VoxelModel): void {
    // a stack per car: it keeps the car's last picture and reuses it while the car does not turn
    this.sprites.push(new CarSprite(car, model, new LiveStack(this.maxRadius, this.maxSlices)));
  }

  /** Call right before every simulation step: remembers where each car was. */
  capture(): void {
    for (const s of this.sprites) s.capture();
  }

  /** Call once per frame after the steps: `alpha` 0 shows the previous step, 1 the latest. */
  blend(alpha: number): void {
    for (const s of this.sprites) s.blend(alpha);
  }

  /** Where a car is drawn this frame, or its simulation state if it is not in this layer. */
  shownPose(car: Car): Readonly<CarPose> {
    return this.sprites.find((s) => s.car === car)?.shown ?? car;
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    for (const s of this.sprites) {
      const sx = s.sx(cam);
      const sy = s.sy(cam);
      s.visible = !(sx < -120 || sx > width + 120 || sy < -120 || sy > height + 120);
      if (!s.visible) continue;
      s.depth = sy;
      s.covered = false;
      s.fitBox(sx, sy);
      out.push(s);
    }
  }

  drawGhosts(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    // only where something was drawn over the car: elsewhere the ghost would land on the car itself
    for (const s of this.sprites) if (s.visible && s.covered === true) s.drawGhost(ctx, cam);
  }
}
