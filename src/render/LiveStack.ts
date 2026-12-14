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
  /** the part of the scratch surface the latest stack covers: only that is cleared, masked and copied */
  private bx = 0;
  private by = 0;
  private bw = 0;
  private bh = 0;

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
    // clear what the previous car left, then work only inside this car's box: a car takes a fraction of the
    // square that any angle needs, and every pixel of that square would be copied five or six times
    if (this.bw > 0) g.clearRect(this.bx, this.by, this.bw, this.bh);
    this.fitBox(sw, sh, n, c, s, roll, pitch, spread);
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
    const X = Math.round(sx - this.cx) + this.bx;
    const Y = Math.round(sy - this.cy) + this.by;
    const { bx, by, bw, bh } = this;
    if (pose.silhouette !== undefined) {
      this.fillMask(pose.silhouette);
      ctx.drawImage(this.mask.canvas, bx, by, bw, bh, X, Y, bw, bh);
      return;
    }
    if (pose.outline !== false) {
      this.fillMask(OUTLINE_CSS);
      const m = this.mask.canvas;
      ctx.drawImage(m, bx, by, bw, bh, X - 1, Y, bw, bh);
      ctx.drawImage(m, bx, by, bw, bh, X + 1, Y, bw, bh);
      ctx.drawImage(m, bx, by, bw, bh, X, Y - 1, bw, bh);
      ctx.drawImage(m, bx, by, bw, bh, X, Y + 1, bw, bh);
    }
    ctx.drawImage(this.scratch.canvas, bx, by, bw, bh, X, Y, bw, bh);
  }

  /** The box on the scratch surface that a stack of these slices, turned and leaning, can touch. */
  private fitBox(
    sw: number,
    sh: number,
    n: number,
    c: number,
    s: number,
    roll: number,
    pitch: number,
    spread: number,
  ): void {
    const ac = Math.abs(c);
    const as = Math.abs(s);
    // corners of a turned slice: half extents across and (squashed) down the screen, plus a pixel each way
    const ex = (ac * sw + as * sh) / 2 + 2;
    const ey = ((as * sw + ac * sh) / 2) * SQUASH + 2;
    const lean = (Math.abs(roll) + Math.abs(pitch)) * n;
    const W = this.scratch.canvas.width;
    const H = this.scratch.canvas.height;
    const x0 = Math.max(0, Math.floor(this.cx - ex - lean));
    const x1 = Math.min(W, Math.ceil(this.cx + ex + lean));
    const y0 = Math.max(0, Math.floor(this.cy - ey - lean - Math.max(0, n - 1) * spread));
    const y1 = Math.min(H, Math.ceil(this.cy + ey + lean));
    this.bx = x0;
    this.by = y0;
    this.bw = Math.max(1, x1 - x0);
    this.bh = Math.max(1, y1 - y0);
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
    const { bx, by, bw, bh } = this;
    m.globalCompositeOperation = 'copy';
    m.drawImage(this.scratch.canvas, bx, by, bw, bh, bx, by, bw, bh);
    m.globalCompositeOperation = 'source-in';
    m.fillStyle = colour;
    m.fillRect(bx, by, bw, bh);
  }
}
