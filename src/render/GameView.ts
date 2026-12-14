import { makeSurface, type Surface } from './canvas';

/**
 * The low resolution game screen. The canvas holds whole game pixels and is scaled up by an integer factor
 * with nearest-neighbour sampling, which is what gives the picture its pixel look.
 */
export class GameView {
  readonly ctx: CanvasRenderingContext2D;
  /** size in game pixels */
  width = 320;
  height = 240;
  /** screen pixels per game pixel, in CSS units */
  cssScale = 1;
  /** where the camera target sits on screen */
  anchorX = 160;
  anchorY = 168;
  /** scratch layer for shadows, same size as the screen */
  shadows: Surface = makeSurface(1, 1);

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** game pixels of height to aim for: lower is closer in */
    private readonly targetHeight = 500,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    const k = Math.max(1, Math.round((cssH / this.targetHeight) * dpr));
    // two spare pixels each way: the canvas slides by fractions of a game pixel to scroll smoothly
    this.width = Math.ceil((cssW * dpr) / k) + 2;
    this.height = Math.ceil((cssH * dpr) / k) + 2;
    this.cssScale = k / dpr;
    this.anchorX = Math.round(this.width / 2);
    this.anchorY = Math.round(this.height * 0.7);
    const cv = this.canvas;
    cv.width = this.width;
    cv.height = this.height;
    cv.style.width = `${String(this.width * this.cssScale)}px`;
    cv.style.height = `${String(this.height * this.cssScale)}px`;
    cv.style.left = cv.style.top = `${String(-this.cssScale)}px`;
    cv.style.position = 'absolute';
    this.ctx.imageSmoothingEnabled = false;
    this.shadows = makeSurface(this.width, this.height);
  }

  /** Slide the canvas by a fraction of a game pixel. */
  slide(fx: number, fy: number): void {
    this.canvas.style.transform = `translate3d(${(fx * this.cssScale).toFixed(3)}px,${(fy * this.cssScale).toFixed(3)}px,0)`;
  }
}
