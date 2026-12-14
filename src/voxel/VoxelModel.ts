import { makeSurface } from '@/render/canvas';
import { shadeVox, type ShadeOptions } from './shadeVox';
import type { Vox } from './Vox';

export type OutlineStyle = 'hard' | 'soft' | 'none';

export interface ModelOptions extends ShadeOptions {
  outline?: OutlineStyle;
  castsShadow?: boolean;
}

/** Widest strip canvas every browser accepts. Taller models wrap their slices onto more rows. */
const MAX_STRIP_WIDTH = 16384;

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
    /** slices per row of the strip canvas; equal to n unless the model is too tall for one row */
    readonly cols: number = n,
  ) {}

  static fromVox(vox: Vox, opts: ModelOptions = {}): VoxelModel {
    const s = shadeVox(vox, opts);
    const cols = Math.max(1, Math.min(s.n, Math.floor(MAX_STRIP_WIDTH / s.sw)));
    const rows = Math.ceil(s.n / cols);
    const { canvas, ctx } = makeSurface(s.sw * cols, s.sh * rows);
    const image = new ImageData(s.data, s.sw * s.n, s.sh);
    for (let r = 0; r < rows; r++) {
      const x0 = r * cols * s.sw;
      ctx.putImageData(image, -x0, r * s.sh, x0, 0, cols * s.sw, s.sh);
    }
    return new VoxelModel(
      canvas,
      s.sw,
      s.sh,
      s.n,
      opts.outline ?? 'hard',
      opts.castsShadow ?? true,
      cols,
    );
  }

  /** Where slice k sits in the strip (and in the silhouette), pixels. */
  sliceX(k: number): number {
    return (k % this.cols) * this.sw;
  }

  sliceY(k: number): number {
    return Math.floor(k / this.cols) * this.sh;
  }

  /** Radius of the circle the slices sweep when the model turns. */
  get radius(): number {
    return Math.ceil(Math.hypot(this.sw, this.sh) / 2) + 1;
  }

  /**
   * Give back the memory of the slice canvases. Call it once nothing will stack this model again, for example
   * after it was baked into a sprite. The sizes (sw, sh, n) stay valid.
   */
  release(): void {
    this.strip.width = this.strip.height = 1;
    if (this.silhouetteCanvas) this.silhouetteCanvas.width = this.silhouetteCanvas.height = 1;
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
