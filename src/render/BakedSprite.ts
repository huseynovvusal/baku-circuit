import { TAU } from '@/core/math';
import type { VoxelModel } from '@/voxel/VoxelModel';
import { makeSurface } from './canvas';
import { OUTLINE_RGB, SHADOW_DX, SHADOW_DY, SQUASH } from './projection';

interface Atlas {
  readonly canvas: HTMLCanvasElement;
  /** cell size and the anchor (the model's ground centre) inside a cell */
  readonly cw: number;
  readonly ch: number;
  readonly ax: number;
  readonly ay: number;
  readonly cols: number;
}

const MAX_ATLAS_WIDTH = 2048;

/**
 * A model stacked once for a fixed number of view angles. Drawing it later is a single drawImage.
 * Used for scenery, which never rolls or pitches.
 */
export class BakedSprite {
  private readonly body: Atlas;
  private readonly shadow: Atlas | null;

  /** @param scale game pixels per voxel: 1 for a full-detail model, 2 for one on the coarse grid */
  constructor(
    readonly model: VoxelModel,
    readonly angles: number,
    private readonly scale = 1,
  ) {
    this.body = this.bakeBody();
    this.shadow = model.castsShadow ? this.bakeShadow() : null;
  }

  /** How far the sprite reaches left/right of and above its anchor, for culling. */
  get reachX(): number {
    return this.body.ax * this.scale;
  }
  get reachUp(): number {
    return this.body.ay * this.scale;
  }

  draw(ctx: CanvasRenderingContext2D, sx: number, sy: number, angle: number): void {
    this.blit(ctx, this.body, sx, sy, angle);
  }

  drawShadow(ctx: CanvasRenderingContext2D, sx: number, sy: number, angle: number): void {
    if (this.shadow) this.blit(ctx, this.shadow, sx, sy, angle);
  }

  private blit(
    ctx: CanvasRenderingContext2D,
    a: Atlas,
    sx: number,
    sy: number,
    angle: number,
  ): void {
    let i = Math.round((angle / TAU) * this.angles) % this.angles;
    if (i < 0) i += this.angles;
    ctx.drawImage(
      a.canvas,
      (i % a.cols) * a.cw,
      Math.floor(i / a.cols) * a.ch,
      a.cw,
      a.ch,
      Math.round(sx) - a.ax * this.scale,
      Math.round(sy) - a.ay * this.scale,
      a.cw * this.scale,
      a.ch * this.scale,
    );
  }

  private bakeBody(): Atlas {
    const model = this.model;
    const { sw, sh, n, strip, radius: R } = model;
    const cw = 2 * R + 2;
    const ch = Math.ceil(2 * R * SQUASH) + n + 3;
    const ax = R + 1;
    const ay = ch - 2 - Math.ceil(R * SQUASH);
    const cols = Math.max(1, Math.min(this.angles, Math.floor(MAX_ATLAS_WIDTH / cw)));
    const { canvas, ctx } = makeSurface(cols * cw, Math.ceil(this.angles / cols) * ch);
    for (let i = 0; i < this.angles; i++) {
      const a = (i / this.angles) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const ox = (i % cols) * cw + ax;
      const oy = Math.floor(i / cols) * ch + ay;
      for (let k = 0; k < n; k++) {
        ctx.setTransform(c, s * SQUASH, -s, c * SQUASH, ox, oy - k);
        ctx.drawImage(strip, model.sliceX(k), model.sliceY(k), sw, sh, -sw / 2, -sh / 2, sw, sh);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.hardenAndOutline(ctx, canvas.width, canvas.height);
    return { canvas, cw, ch, ax, ay, cols };
  }

  /** Make every pixel fully opaque or fully clear, then draw a dark line around the finished stack. */
  private hardenAndOutline(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const solid = new Uint8Array(W * H);
    for (let i = 0, p = 3; i < W * H; i++, p += 4) {
      if ((d[p] ?? 0) > 110) {
        solid[i] = 1;
        d[p] = 255;
      } else d[p] = 0;
    }
    if (this.model.outline !== 'none') {
      const alpha = this.model.outline === 'soft' ? 120 : 215;
      for (let y = 1; y < H - 1; y++)
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          if (solid[i] || !(solid[i - 1] || solid[i + 1] || solid[i - W] || solid[i + W])) continue;
          const p = i * 4;
          d[p] = OUTLINE_RGB[0];
          d[p + 1] = OUTLINE_RGB[1];
          d[p + 2] = OUTLINE_RGB[2];
          d[p + 3] = alpha;
        }
    }
    ctx.putImageData(img, 0, 0);
  }

  /** The black slices pushed sideways as they rise: a cast shadow on flat ground. */
  private bakeShadow(): Atlas {
    const model = this.model;
    const { sw, sh, n, radius: R, silhouette } = model;
    const cw = 2 * R + 2 + Math.ceil(n * SHADOW_DX) + 1;
    const ch = Math.ceil(2 * R * SQUASH) + 2 + Math.ceil(n * SHADOW_DY) + 1;
    const ax = R + 1;
    const ay = Math.ceil(R * SQUASH) + 1;
    const cols = Math.max(1, Math.min(this.angles, Math.floor(MAX_ATLAS_WIDTH / cw)));
    const { canvas, ctx } = makeSurface(cols * cw, Math.ceil(this.angles / cols) * ch);
    const step = n > 14 ? 2 : 1;
    for (let i = 0; i < this.angles; i++) {
      const a = (i / this.angles) * TAU;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const ox = (i % cols) * cw + ax;
      const oy = Math.floor(i / cols) * ch + ay;
      for (let k = 0; k < n; k += step) {
        ctx.setTransform(
          c,
          s * SQUASH,
          -s,
          c * SQUASH,
          ox + Math.round(k * SHADOW_DX),
          oy + Math.round(k * SHADOW_DY),
        );
        ctx.drawImage(
          silhouette,
          model.sliceX(k),
          model.sliceY(k),
          sw,
          sh,
          -sw / 2,
          -sh / 2,
          sw,
          sh,
        );
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return { canvas, cw, ch, ax, ay, cols };
  }
}
