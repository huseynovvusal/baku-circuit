import { makeSurface } from '../canvas';

/** Longest stretch drawn by one call, pixels. */
const SPAN = 2048;

/**
 * One pixel wide lines with hard pixels at any angle. The canvas would smooth a stroked line; instead a
 * one pixel strip of an image is sheared along the line, and with smoothing off the strip breaks into the
 * same steps a hand-drawn pixel line has. The clear rows beside the strip keep its edges hard.
 */
export class PixelLine {
  private readonly across: HTMLCanvasElement;
  private readonly down: HTMLCanvasElement;

  /** strip size across the line: the line itself and a clear pixel on each side */
  private readonly size: number;

  /** @param thickness line width in pixels */
  constructor(
    cssColour: string,
    private readonly thickness = 1,
  ) {
    const size = thickness + 2;
    this.size = size;
    const h = makeSurface(SPAN, size);
    h.ctx.fillStyle = cssColour;
    h.ctx.fillRect(0, 1, SPAN, thickness);
    this.across = h.canvas;
    const v = makeSurface(size, SPAN);
    v.ctx.fillStyle = cssColour;
    v.ctx.fillRect(1, 0, thickness, SPAN);
    this.down = v.canvas;
  }

  /** Draw from (x0, y0) to (x1, y1) in screen pixels. Leaves its own transform on the context. */
  draw(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx < 0) {
        this.shallow(ctx, x1, y1, -dx, -dy);
      } else this.shallow(ctx, x0, y0, dx, dy);
    } else if (dy < 0) this.steep(ctx, x1, y1, -dx, -dy);
    else this.steep(ctx, x0, y0, dx, dy);
  }

  /** A vertical line on whole pixels: column x, from y0 down to y1. */
  vertical(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number): void {
    const top = Math.round(Math.min(y0, y1));
    const len = Math.round(Math.max(y0, y1)) - top;
    ctx.setTransform(1, 0, 0, 1, x - 1 - (this.thickness >> 1), top);
    for (let v = 0; v < len; v += SPAN) {
      const n = Math.min(SPAN, len - v);
      ctx.drawImage(this.down, 0, 0, this.size, n, 0, v, this.size, n);
    }
  }

  private shallow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    dx: number,
    dy: number,
  ): void {
    if (dx < 0.01) return;
    // half a pixel more at each end, so lines that meet in a corner leave no hole
    ctx.setTransform(1, dy / dx, 0, 1, x, y);
    const len = dx + 1;
    const size = this.size;
    for (let u = 0; u < len; u += SPAN) {
      const n = Math.min(SPAN, len - u);
      ctx.drawImage(this.across, 0, 0, n, size, u - 0.5, -size / 2, n, size);
    }
  }

  private steep(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number): void {
    ctx.setTransform(1, 0, dx / dy, 1, x, y);
    const len = dy + 1;
    const size = this.size;
    for (let v = 0; v < len; v += SPAN) {
      const n = Math.min(SPAN, len - v);
      ctx.drawImage(this.down, 0, 0, size, n, -size / 2, v - 0.5, size, n);
    }
  }
}
