import { PX_PER_M } from '@/core/units';
import { makeSurface, type Surface } from './canvas';

/** Most game pixels drawn per frame; a bigger screen gets a bigger pixel instead. */
const MAX_PIXELS = 1_100_000;
/**
 * Dustline Rally shows 468 game pixels of height on a desktop, 304 on a short screen and 480 upright, at about
 * 6.5 pixels per metre. The same distances at our scale:
 */
const VIEW_METRES = { desktop: 72, short: 47, upright: 74 } as const;

/** True when the canvas already has this size, so a resize can be skipped. */
function hasSize(canvas: HTMLCanvasElement, width: number, height: number): boolean {
  return canvas.width === width && canvas.height === height;
}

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
    /** game pixels of height to show (lower is closer in); null picks it from the screen like Dustline Rally */
    private readonly targetHeight: number | null = null,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  resize(cssW: number, cssH: number, dpr: number): void {
    const target = this.targetHeight ?? GameView.heightFor(cssW, cssH);
    let k = Math.max(1, Math.round((cssH / target) * dpr));
    // two spare pixels each way: the canvas slides by fractions of a game pixel to scroll smoothly
    const size = (): void => {
      this.width = Math.ceil((cssW * dpr) / k) + 2;
      this.height = Math.ceil((cssH * dpr) / k) + 2;
    };
    size();
    while (this.width * this.height > MAX_PIXELS) {
      k++;
      size();
    }
    if (hasSize(this.canvas, this.width, this.height) && this.cssScale === k / dpr) return;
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

  /** Height of the view in game pixels for a screen of this size, matching the reference camera distance. */
  static heightFor(cssW: number, cssH: number): number {
    const metres =
      cssH >= cssW ? VIEW_METRES.upright : cssH < 520 ? VIEW_METRES.short : VIEW_METRES.desktop;
    return metres * PX_PER_M;
  }

  /** Slide the canvas by a fraction of a game pixel. */
  slide(fx: number, fy: number): void {
    this.canvas.style.transform = `translate3d(${(fx * this.cssScale).toFixed(3)}px,${(fy * this.cssScale).toFixed(3)}px,0)`;
  }
}
