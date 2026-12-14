import type { Car } from '@/sim/Car';
import type { VoxelModel } from '@/voxel/VoxelModel';
import type { FollowCamera } from './FollowCamera';
import { LiveStack, type StackPose } from './LiveStack';
import type { SceneItem, SceneLayer } from './Scene';

/** One car on screen: its simulation state plus the model to draw it with. */
class CarSprite implements SceneItem {
  depth = 0;

  constructor(
    readonly car: Car,
    private readonly model: VoxelModel,
    private readonly stack: LiveStack,
  ) {}

  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.stack.draw(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.car.heading + cam.phi,
      this.pose(true),
    );
  }

  drawShadow(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    this.stack.drawShadow(
      ctx,
      this.model,
      this.sx(cam),
      this.sy(cam),
      this.car.heading + cam.phi,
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
      this.car.heading + cam.phi,
      this.pose(false),
    );
    ctx.globalAlpha = 1;
  }

  private sx(cam: FollowCamera): number {
    return cam.screenX(this.car.x, this.car.y);
  }

  private sy(cam: FollowCamera): number {
    return cam.screenY(this.car.x, this.car.y);
  }

  private pose(outline: boolean): StackPose {
    return { roll: this.car.roll, pitch: this.car.pitch, outline };
  }
}

/** Draws the cars of a race into the scene. */
export class CarLayer implements SceneLayer {
  private readonly sprites: CarSprite[] = [];
  private readonly stack: LiveStack;

  /** @param maxRadius half the diagonal of the largest car model, in pixels */
  constructor(maxRadius: number, maxSlices: number) {
    this.stack = new LiveStack(maxRadius, maxSlices);
  }

  add(car: Car, model: VoxelModel): void {
    this.sprites.push(new CarSprite(car, model, this.stack));
  }

  collect(cam: FollowCamera, width: number, height: number, out: SceneItem[]): void {
    for (const s of this.sprites) {
      const sx = cam.screenX(s.car.x, s.car.y);
      const sy = cam.screenY(s.car.x, s.car.y);
      if (sx < -120 || sx > width + 120 || sy < -120 || sy > height + 120) continue;
      s.depth = sy;
      out.push(s);
    }
  }

  drawGhosts(ctx: CanvasRenderingContext2D, cam: FollowCamera): void {
    for (const s of this.sprites) s.drawGhost(ctx, cam);
  }
}
