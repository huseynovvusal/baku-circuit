import { PX_PER_M } from '@/core/units';
import { makeSurface, type Surface } from './canvas';

/** Most game pixels drawn per frame; a bigger screen gets a bigger pixel instead. */
const MAX_PIXELS = 1_100_000;
/**
 * Metres of ground from the top of the screen to the bottom at the widest view. Dustline Rally shows about
 * 72 m on a desktop; a formula car is a third narrower than a rally car, so the camera sits closer to keep
 * the car a readable size. The speed zoom in Game closes in further when the car is slow.
 */
const VIEW_METRES = { desktop: 42, short: 30, upright: 50 } as const;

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
  /**
   * How much closer the nearest view is than the widest one. The canvas always holds the widest view and is
   * magnified around the anchor; at both ends of the range a game pixel is a whole number of screen pixels.
   */
  closeFactor = 1;
  private zoom = 1;
  /** device pixels per CSS pixel */
  private dpr = 1;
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
    this.dpr = dpr;
    // the near view makes a game pixel k + 1 screen pixels instead of k, so it stays sharp. Never closer
    // than one and a half times: on a low-density screen k is 1, doubling would be too much, and anything
    // between 1 and 2 would draw uneven pixels, so such a screen keeps the widest view.
    this.closeFactor = (k + 1) / k <= 1.5 ? (k + 1) / k : 1;
    this.anchorX = Math.round(this.width / 2);
    this.anchorY = Math.round(this.height * 0.7);
    const cv = this.canvas;
    cv.width = this.width;
    cv.height = this.height;
    cv.style.width = `${String(this.width * this.cssScale)}px`;
    cv.style.height = `${String(this.height * this.cssScale)}px`;
    cv.style.left = cv.style.top = `${String(-this.cssScale)}px`;
    cv.style.position = 'absolute';
    cv.style.transformOrigin = `${String(this.anchorX * this.cssScale)}px ${String(this.anchorY * this.cssScale)}px`;
    this.ctx.imageSmoothingEnabled = false;
    this.shadows = makeSurface(this.width, this.height);
  }

  /** Height of the view in game pixels for a screen of this size, matching the reference camera distance. */
  static heightFor(cssW: number, cssH: number): number {
    const metres =
      cssH >= cssW ? VIEW_METRES.upright : cssH < 520 ? VIEW_METRES.short : VIEW_METRES.desktop;
    return metres * PX_PER_M;
  }

  /**
   * Place the picture on screen: slide it by a fraction of a game pixel (smooth scrolling) and magnify it
   * around the anchor. zoom 1 is the widest view, `closeFactor` the nearest.
   */
  present(fx: number, fy: number, zoom = 1): void {
    this.zoom = Math.min(this.closeFactor, Math.max(1, zoom));
    const scale = this.cssScale * this.zoom;
    // slide by whole device pixels: a fraction of one would resample the picture and make some game pixels
    // a screen pixel wider than others
    const px = (v: number): string => (Math.round(v * scale * this.dpr) / this.dpr).toFixed(3);
    this.canvas.style.transform = `translate3d(${px(fx)}px,${px(fy)}px,0) scale(${this.zoom.toFixed(4)})`;
  }

  /** Slide only, at the widest view. */
  slide(fx: number, fy: number): void {
    this.present(fx, fy, 1);
  }
}
