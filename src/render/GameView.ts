import { PX_PER_M } from '@/core/units';
import { makeSurface, type Surface } from './canvas';
import { SQUASH } from './projection';

/** Most game pixels drawn per frame; a bigger screen gets a bigger pixel instead. */
const MAX_PIXELS = 1_100_000;
/**
 * Metres of ground from the top of the screen to the bottom at the widest view. Dustline Rally shows about
 * 72 m on a desktop; a formula car is a third narrower than a rally car, so the camera sits closer to keep
 * the car a readable size. The camera's director zooms from this base view (see FollowCamera).
 */
const VIEW_METRES = { desktop: 42, short: 30, upright: 50 } as const;

/** True when the canvas already has this size, so a resize can be skipped. */
function hasSize(canvas: HTMLCanvasElement, width: number, height: number): boolean {
  return canvas.width === width && canvas.height === height;
}

/**
 * Most game pixels in the wide-open view a director may pull back to on fast straights: about twice the base
 * budget. Drawing cost grows with the pixel count (4x pixels made a frame about 4.7x slower) and so does the
 * ground the tile cache must hold.
 */
const MAX_FAR_PIXELS = 2_200_000;

/**
 * The widest view this screen can pull back to: (k - 1) / k when it fits the budget (every game pixel a whole
 * number of device pixels), else 3/4 when a game pixel is 2 device pixels (1.5 device pixels each: crisp
 * enough on a high-density screen), else 1 (no step out).
 */
export function farZoomFor(k: number, basePixels: number): number {
  const fits = (z: number): boolean => basePixels / (z * z) <= MAX_FAR_PIXELS;
  const crisp = (k - 1) / k;
  if (k >= 2 && fits(crisp)) return crisp;
  if (k === 2 && fits(0.75)) return 0.75;
  return 1;
}
/** The closest the canvas may be magnified (the director's own limit is lower). */
const MAX_ZOOM = 2;

/**
 * The low resolution game screen. The canvas holds whole game pixels and is scaled up by an integer factor
 * with nearest-neighbour sampling, which is what gives the picture its pixel look.
 *
 * Zoom: 1 is the base view, where a game pixel is `k` device pixels. The canvas is magnified (zoom > 1) or
 * shown smaller (zoom < 1) around the anchor, which stays at the same place on screen. Crisp zooms make a
 * game pixel a whole number of device pixels: (k + 1) / k closer, `farZoom` (see `farZoomFor`) wider. For a zoom
 * below 1 the canvas must hold more game pixels: `resize` takes the smallest zoom it must cover (`reach`).
 */
export class GameView {
  readonly ctx: CanvasRenderingContext2D;
  /** size in game pixels */
  width = 320;
  height = 240;
  /** screen pixels per game pixel at the base view, in CSS units */
  cssScale = 1;
  /** device pixels per game pixel at the base view, a whole number */
  k = 1;
  /** where the camera target sits on the canvas, game pixels */
  anchorX = 160;
  anchorY = 168;
  /** the widest crisp zoom this screen offers, (k - 1) / k, or 1 when it offers none */
  farZoom = 1;
  /** the smallest zoom the canvas covers now */
  reach = 1;
  private zoom = 1;
  /** device pixels per CSS pixel */
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  /** where the anchor sits on screen, CSS pixels */
  private screenX = 0;
  private screenY = 0;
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

  /**
   * Fit the canvas to the screen. `reach` is the smallest zoom it must cover: 1 normally, `farZoom` while the
   * view is pulled back. Does nothing when nothing changed.
   */
  resize(cssW: number, cssH: number, dpr: number, reach = 1): void {
    const target = this.targetHeight ?? GameView.heightFor(cssW, cssH);
    let k = Math.max(1, Math.round((cssH / target) * dpr));
    // two spare pixels each way: the canvas slides by fractions of a game pixel to scroll smoothly
    const baseW = (): number => Math.ceil((cssW * dpr) / k) + 2;
    const baseH = (): number => Math.ceil((cssH * dpr) / k) + 2;
    while (baseW() * baseH() > MAX_PIXELS) k++;
    const farZoom = farZoomFor(k, baseW() * baseH());
    const r = Math.min(1, Math.max(farZoom, reach));
    if (
      cssW === this.cssW &&
      cssH === this.cssH &&
      dpr === this.dpr &&
      k === this.k &&
      r === this.reach &&
      hasSize(this.canvas, this.width, this.height)
    )
      return;
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.k = k;
    this.cssScale = k / dpr;
    this.farZoom = farZoom;
    this.reach = r;
    // the anchor's place on screen comes from the base view, whatever the canvas covers
    this.screenX = (Math.round(baseW() / 2) - 1) * this.cssScale;
    this.screenY = (Math.round(baseH() * 0.7) - 1) * this.cssScale;
    const unit = this.cssScale * r;
    this.anchorX = Math.ceil(this.screenX / unit) + 1;
    this.anchorY = Math.ceil(this.screenY / unit) + 1;
    this.width = this.anchorX + Math.ceil((cssW - this.screenX) / unit) + 1;
    this.height = this.anchorY + Math.ceil((cssH - this.screenY) / unit) + 1;
    const cv = this.canvas;
    cv.width = this.width;
    cv.height = this.height;
    cv.style.width = `${String(this.width * this.cssScale)}px`;
    cv.style.height = `${String(this.height * this.cssScale)}px`;
    cv.style.left = `${String(this.screenX - this.anchorX * this.cssScale)}px`;
    cv.style.top = `${String(this.screenY - this.anchorY * this.cssScale)}px`;
    cv.style.position = 'absolute';
    cv.style.transformOrigin = `${String(this.anchorX * this.cssScale)}px ${String(this.anchorY * this.cssScale)}px`;
    this.ctx.imageSmoothingEnabled = false;
    this.shadows = makeSurface(this.width, this.height);
  }

  /** Half the diagonal of the screen at the far view, metres of ground: what must be ready round the camera. */
  get farRadius(): number {
    const halfW = this.cssW / 2 / this.cssScale / PX_PER_M;
    const halfH = this.cssH / 2 / this.cssScale / (PX_PER_M * SQUASH);
    return Math.hypot(halfW, halfH) / this.farZoom;
  }

  /** Height of the view in game pixels for a screen of this size, matching the reference camera distance. */
  static heightFor(cssW: number, cssH: number): number {
    const metres =
      cssH >= cssW ? VIEW_METRES.upright : cssH < 520 ? VIEW_METRES.short : VIEW_METRES.desktop;
    return metres * PX_PER_M;
  }

  /**
   * Place the picture on screen: slide it by a fraction of a game pixel (smooth scrolling) and scale it
   * around the anchor. 1 is the base view; the zoom is held between `reach` and MAX_ZOOM.
   */
  present(fx: number, fy: number, zoom = 1): void {
    this.zoom = Math.min(MAX_ZOOM, Math.max(this.reach, zoom));
    const scale = this.cssScale * this.zoom;
    // slide by whole device pixels: a fraction of one would resample the picture and make some game pixels
    // a screen pixel wider than others
    const px = (v: number): string => (Math.round(v * scale * this.dpr) / this.dpr).toFixed(3);
    this.canvas.style.transform = `translate3d(${px(fx)}px,${px(fy)}px,0) scale(${this.zoom.toFixed(4)})`;
  }

  /** Slide only, at the base view. */
  slide(fx: number, fy: number): void {
    this.present(fx, fy, 1);
  }
}
