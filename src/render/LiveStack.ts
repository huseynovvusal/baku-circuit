import type { VoxelModel } from '@/voxel/VoxelModel';
import { makeSurface, type Surface } from './canvas';
import { OUTLINE_CSS, SHADOW_DX, SHADOW_DY, SQUASH } from './projection';

export interface StackPose {
  /** lean across the model, pixels of shift per slice */
  roll?: number;
  /** lean along the model, pixels of shift per slice */
  pitch?: number;
  /** slice spacing, 1 = normal, less when the suspension is compressed */
  spread?: number;
  outline?: boolean;
  /** draw only a flat shape in this colour */
  silhouette?: string;
}

/**
 * Stacks a model slice by slice every frame. Slower than a BakedSprite but the angle is exact and the model
 * can roll and pitch. Used for cars.
 */
export class LiveStack {
  private readonly size: number;
  private readonly cx: number;
  private readonly cy: number;
  private readonly scratch: Surface;
  private readonly mask: Surface;

  /** @param maxRadius the largest model radius this stack will be asked to draw */
  constructor(maxRadius: number, maxSlices: number) {
    this.size = 2 * maxRadius + 8;
    this.cx = this.size / 2;
    this.cy = this.size - maxRadius - 4;
    const h = this.size + maxSlices;
    this.scratch = makeSurface(this.size, h);
    this.mask = makeSurface(this.size, h);
    this.cy += maxSlices;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    sx: number,
    sy: number,
    angle: number,
    pose: StackPose = {},
  ): void {
    const { sw, sh, n, strip } = m;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const roll = pose.roll ?? 0;
    const pitch = pose.pitch ?? 0;
    const spread = pose.spread ?? 1;
    const g = this.scratch.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.scratch.canvas.width, this.scratch.canvas.height);
    for (let k = 0; k < n; k++) {
      // roll shifts the upper slices across the car, pitch shifts them along it
      const lx = pitch * k;
      const ly = roll * k;
      g.setTransform(
        c,
        s * SQUASH,
        -s,
        c * SQUASH,
        this.cx + lx * c - ly * s,
        this.cy - k * spread + (lx * s + ly * c) * SQUASH,
      );
      g.drawImage(strip, m.sliceX(k), m.sliceY(k), sw, sh, -sw / 2, -sh / 2, sw, sh);
    }
    const X = Math.round(sx - this.cx);
    const Y = Math.round(sy - this.cy);
    if (pose.silhouette !== undefined) {
      this.fillMask(pose.silhouette);
      ctx.drawImage(this.mask.canvas, X, Y);
      return;
    }
    if (pose.outline !== false) {
      this.fillMask(OUTLINE_CSS);
      ctx.drawImage(this.mask.canvas, X - 1, Y);
      ctx.drawImage(this.mask.canvas, X + 1, Y);
      ctx.drawImage(this.mask.canvas, X, Y - 1);
      ctx.drawImage(this.mask.canvas, X, Y + 1);
    }
    ctx.drawImage(this.scratch.canvas, X, Y);
  }

  /** Shadow drawn straight into the shadow layer. `lift` is the height above ground in pixels. */
  drawShadow(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    sx: number,
    sy: number,
    angle: number,
    lift = 0,
  ): void {
    const { sw, sh, n, silhouette } = m;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let k = 0; k < n; k += 2) {
      ctx.setTransform(
        c,
        s * SQUASH,
        -s,
        c * SQUASH,
        Math.round(sx + (k + lift) * SHADOW_DX),
        Math.round(sy + (k + lift) * SHADOW_DY),
      );
      ctx.drawImage(silhouette, m.sliceX(k), m.sliceY(k), sw, sh, -sw / 2, -sh / 2, sw, sh);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private fillMask(colour: string): void {
    const m = this.mask.ctx;
    m.globalCompositeOperation = 'copy';
    m.drawImage(this.scratch.canvas, 0, 0);
    m.globalCompositeOperation = 'source-in';
    m.fillStyle = colour;
    m.fillRect(0, 0, this.mask.canvas.width, this.mask.canvas.height);
  }
}
