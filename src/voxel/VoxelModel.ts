import { makeSurface } from '@/render/canvas';
import { shadeVox, type ShadeOptions } from './shadeVox';
import type { Vox } from './Vox';

export type OutlineStyle = 'hard' | 'soft' | 'none';

export interface ModelOptions extends ShadeOptions {
  outline?: OutlineStyle;
  castsShadow?: boolean;
}

/** A voxel volume cut into slices and ready to be stacked by the renderer. */
export class VoxelModel {
  /** black copy of the strip, made on first use, for shadows and silhouettes */
  private silhouetteCanvas: HTMLCanvasElement | null = null;

  private constructor(
    readonly strip: HTMLCanvasElement,
    /** slice width and height, pixels */
    readonly sw: number,
    readonly sh: number,
    /** number of slices */
    readonly n: number,
    readonly outline: OutlineStyle,
    readonly castsShadow: boolean,
  ) {}

  static fromVox(vox: Vox, opts: ModelOptions = {}): VoxelModel {
    const s = shadeVox(vox, opts);
    const { canvas, ctx } = makeSurface(s.sw * s.n, s.sh);
    ctx.putImageData(new ImageData(s.data, s.sw * s.n, s.sh), 0, 0);
    return new VoxelModel(
      canvas,
      s.sw,
      s.sh,
      s.n,
      opts.outline ?? 'hard',
      opts.castsShadow ?? true,
    );
  }

  /** Radius of the circle the slices sweep when the model turns. */
  get radius(): number {
    return Math.ceil(Math.hypot(this.sw, this.sh) / 2) + 1;
  }

  get silhouette(): HTMLCanvasElement {
    if (!this.silhouetteCanvas) {
      const { canvas, ctx } = makeSurface(this.strip.width, this.strip.height);
      ctx.drawImage(this.strip, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      this.silhouetteCanvas = canvas;
    }
    return this.silhouetteCanvas;
  }
}
