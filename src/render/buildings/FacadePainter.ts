import { css, mix, shade, type Rgb } from '@/core/color';
import { hash3, mulberry32 } from '@/core/rng';
import { makeSurface } from '../canvas';
import { storeyLayout } from './BuildingPlan';
import type { FacadeSpec } from './skins';

/** Walls up to this height are painted whole; taller ones repeat a block of storeys. */
const FULL_BAKE_PX = 512;
/** Storeys in the repeated block of a tall wall. */
const BLOCK_STOREYS = 8;
/** Clear pixels between two walls in the strip. */
const GUTTER = 2;

/** Fills whole-pixel rectangles and remembers the colour, so runs of one colour cost one style change. */
class Brush {
  private last = -1;

  constructor(readonly ctx: CanvasRenderingContext2D) {}

  rect(colour: Rgb, x: number, y: number, w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    if (colour !== this.last) {
      this.ctx.fillStyle = css(colour);
      this.last = colour;
    }
    this.ctx.fillRect(x, y, w, h);
  }

  /** Forget the colour after something else changed the fill style. */
  reset(): void {
    this.last = -1;
  }
}

/**
 * All walls of one block painted side by side in one image, as if the outline were unrolled: wall 0 on the
 * left, each wall as long as it is in the world (8 pixels per metre). One clear row above and one below
 * keep the top and bottom edges hard when a wall is drawn sheared.
 */
export class FacadeStrip {
  readonly bytes: number;

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** where each wall starts in the strip, pixels */
    private readonly offsets: Float32Array,
    private readonly wallPx: number,
    private readonly cornicePx: number,
    private readonly storeyPx: number,
    /** upper storeys of the real wall and of the painted image */
    private readonly upper: number,
    private readonly baked: number,
    private readonly groundPx: number,
  ) {
    this.bytes = canvas.width * canvas.height * 4;
  }

  /**
   * Draw the stretch u0..u1 (pixels along the wall) of a wall. The context must be set up so that x runs
   * along the wall, y straight down, and the origin is the top of the wall where it starts.
   */
  drawWall(ctx: CanvasRenderingContext2D, edge: number, u0: number, u1: number): void {
    const sx = (this.offsets[edge] ?? 0) + u0;
    const w = u1 - u0;
    const img = this.canvas;
    if (this.baked === this.upper) {
      ctx.drawImage(img, sx, 0, w, this.wallPx + 2, u0, -1, w, this.wallPx + 2);
      return;
    }
    // a tall wall: the top with its block of storeys, the block again as often as needed, the ground floor
    const block = this.baked * this.storeyPx;
    const top = 1 + this.cornicePx + block;
    ctx.drawImage(img, sx, 0, w, top, u0, -1, w, top + 1);
    let y = this.cornicePx + block;
    for (let left = this.upper - this.baked; left > 0; left -= this.baked) {
      const rows = Math.min(left, this.baked) * this.storeyPx;
      ctx.drawImage(img, sx, 1 + this.cornicePx, w, rows, u0, y, w, rows + 1);
      y += rows;
    }
    ctx.drawImage(img, sx, top, w, this.groundPx + 1, u0, y, w, this.groundPx + 1);
  }
}

/** Paints facade strips. One painter serves every building; it only keeps the shared speckle tile. */
export class FacadePainter {
  private readonly speckle: HTMLCanvasElement;

  constructor() {
    const tile = makeSurface(64, 64);
    const rnd = mulberry32(0xfacade);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 64; x++) {
        const r = rnd();
        if (r < 0.07) tile.ctx.fillStyle = 'rgba(0,0,0,0.07)';
        else if (r < 0.12) tile.ctx.fillStyle = 'rgba(255,255,255,0.1)';
        else continue;
        tile.ctx.fillRect(x, y, 1, 1);
      }
    this.speckle = tile.canvas;
  }

  /**
   * @param lengths wall lengths in pixels, in outline order
   * @param wallPx wall height in pixels
   */
  paint(lengths: ArrayLike<number>, wallPx: number, spec: FacadeSpec, seed: number): FacadeStrip {
    const fit = storeyLayout(wallPx, spec.storeyPx, spec.cornicePx, spec.minGroundPx);
    const baked = wallPx <= FULL_BAKE_PX ? fit.upper : Math.min(fit.upper, BLOCK_STOREYS);
    const height = spec.cornicePx + baked * spec.storeyPx + fit.groundPx;
    const offsets = new Float32Array(lengths.length);
    let width = GUTTER;
    for (let i = 0; i < lengths.length; i++) {
      offsets[i] = width;
      width += Math.ceil(lengths[i] ?? 0) + GUTTER;
    }
    const surface = makeSurface(width, height + 2);
    const ctx = surface.ctx;
    const brush = new Brush(ctx);
    // the wall colour runs through the gutters, so a sample that lands just past a wall end still is wall
    brush.rect(spec.wall, 0, 1, width, height);
    const pattern = ctx.createPattern(this.speckle, 'repeat');
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 1, width, height);
      brush.reset();
    }
    const wall = new WallPainter(brush, spec, seed, baked, fit.groundPx);
    for (let i = 0; i < lengths.length; i++)
      wall.paint(offsets[i] ?? 0, Math.max(1, Math.round(lengths[i] ?? 0)), i);
    return new FacadeStrip(
      surface.canvas,
      offsets,
      wallPx,
      spec.cornicePx,
      spec.storeyPx,
      fit.upper,
      baked,
      fit.groundPx,
    );
  }
}

/** Paints one wall after another into a strip. Row 1 of the strip is the top of the wall. */
class WallPainter {
  private readonly groundTop: number;
  private readonly bottom: number;

  constructor(
    private readonly brush: Brush,
    private readonly spec: FacadeSpec,
    private readonly seed: number,
    private readonly storeys: number,
    private readonly groundPx: number,
  ) {
    this.groundTop = 1 + spec.cornicePx + storeys * spec.storeyPx;
    this.bottom = this.groundTop + groundPx;
  }

  paint(x0: number, width: number, wallIndex: number): void {
    const s = this.spec;
    const b = this.brush;
    const curtain = s.windows === 'curtain';
    const bay = Math.min(s.bayPx, Math.max(8, width - 6));
    const margin = curtain ? 0 : 5;
    const count = curtain
      ? Math.ceil(width / bay)
      : width >= 14
        ? Math.max(0, Math.floor((width - 2 * margin) / bay))
        : 0;
    const start = curtain ? x0 : x0 + Math.floor((width - count * bay) / 2);
    if (s.courses) this.courses(x0, width);
    if (s.carpet) this.carpet(x0, width);
    for (let storey = 0; storey < this.storeys; storey++) {
      const y = 1 + s.cornicePx + storey * s.storeyPx;
      for (let i = 0; i < count; i++)
        this.window(start + i * bay, y, bay, this.roll(wallIndex, i, storey), storey);
      if (s.windows === 'rect') b.rect(shade(s.wall, 0.93), x0, y, width, 1);
    }
    if (s.woodBalconies && this.storeys > 0 && count >= 2)
      this.woodBalcony(start, bay, count, wallIndex);
    if (s.pilasters && this.storeys > 0)
      for (let i = 0; i <= count; i++)
        b.rect(s.trim, start + i * bay - 1, 1 + s.cornicePx, 2, this.storeys * s.storeyPx);
    this.ground(x0, width, start, bay, count, wallIndex);
    this.frame(x0, width);
  }

  /** A number in 0..255 for one opening. */
  private roll(wallIndex: number, bayIndex: number, storey: number): number {
    return hash3(this.seed + wallIndex * 131, bayIndex, storey + 17) & 255;
  }

  private glass(roll: number): Rgb {
    const g = this.spec.glass;
    return g[roll % g.length] ?? 0x404a58;
  }

  /** Cornice, the band over the ground floor and the plinth. */
  private frame(x0: number, width: number): void {
    const s = this.spec;
    const b = this.brush;
    if (s.crenels) {
      // merlons with dark gaps between them
      for (let x = x0; x < x0 + width; x += 9) {
        b.rect(s.trim, x, 1, Math.min(6, x0 + width - x), s.cornicePx - 1);
        b.rect(s.dark, x + 6, 1, Math.min(3, Math.max(0, x0 + width - x - 6)), s.cornicePx - 1);
      }
      b.rect(s.dark, x0, s.cornicePx, width, 1);
    } else if (s.cornicePx > 0) {
      b.rect(s.trim, x0, 1, width, s.cornicePx - 1);
      b.rect(s.dark, x0, s.cornicePx, width, 1);
      if (s.cornicePx >= 5)
        for (let x = x0 + 1; x < x0 + width; x += 3) b.rect(s.dark, x, s.cornicePx - 2, 1, 1);
    }
    if (this.storeys > 0 && s.windows !== 'curtain' && s.ground !== 'plain') {
      b.rect(s.trim, x0, this.groundTop, width, 1);
      b.rect(shade(s.wall, 0.8), x0, this.groundTop + 1, width, 1);
    }
    if (s.ground !== 'posts' && this.groundPx > 6)
      b.rect(shade(s.wall, 0.8), x0, this.bottom - 2, width, 2);
  }

  private courses(x0: number, width: number): void {
    const tone = shade(this.spec.wall, 0.93);
    for (let y = this.groundTop + 4; y < this.bottom - 2; y += 4)
      this.brush.rect(tone, x0, y, width, 1);
  }

  /** Bands of woven ornament across the whole wall. */
  private carpet(x0: number, width: number): void {
    const s = this.spec;
    const b = this.brush;
    const top = 1 + s.cornicePx;
    const h = this.groundTop - top;
    if (h < 12) return;
    const band = Math.max(4, Math.round(h * 0.16));
    b.rect(s.accent, x0, top + 2, width, band);
    b.rect(s.accent, x0, top + h - band - 2, width, band);
    b.rect(s.dark, x0, top + 2 + band, width, 1);
    b.rect(s.dark, x0, top + h - band - 3, width, 1);
    const mid = top + (h >> 1);
    const r = Math.max(3, Math.min(9, (h - 2 * band - 10) >> 1));
    for (let cx = x0 + r + 2; cx + r < x0 + width; cx += 2 * r + 4)
      for (let k = -r; k <= r; k++) {
        const half = r - Math.abs(k);
        b.rect(s.accent, cx - half, mid + k, 2 * half + 1, 1);
        if (half > 2) b.rect(s.trim, cx - half + 2, mid + k, 2 * half - 3, 1);
        if (half > 4) b.rect(s.dark, cx - half + 4, mid + k, 2 * half - 7, 1);
      }
    for (let x = x0 + 1; x < x0 + width - 1; x += 4) {
      b.rect(s.trim, x, top + 2 + (band >> 1), 2, 1);
      b.rect(s.trim, x, top + h - 2 - (band >> 1) - 1, 2, 1);
    }
  }

  private window(x: number, y: number, bay: number, roll: number, storey: number): void {
    const s = this.spec;
    const b = this.brush;
    const sp = s.storeyPx;
    switch (s.windows) {
      case 'arch': {
        const w = Math.max(6, Math.min(12, Math.round(bay * 0.42) & ~1));
        const h = sp - 10;
        const ox = x + ((bay - w) >> 1);
        const oy = y + 4;
        this.arch(ox, oy, w, h, this.glass(roll), s.trim);
        b.rect(s.dark, ox + (w >> 1) - 1 + (w & 1), oy + 1, 1, h - 1);
        b.rect(s.dark, ox, oy + Math.round(h * 0.36), w, 1);
        b.rect(s.trim, ox - 2, oy + h, w + 4, 1);
        b.rect(shade(s.wall, 0.8), ox - 1, oy + h + 1, w + 2, 1);
        if (s.balconies && storey === this.storeys - 1 && (roll & 3) !== 0)
          this.railing(ox - 3, oy + h - 5, w + 6);
        break;
      }
      case 'rect': {
        const w = bay - 12;
        const h = 12;
        const ox = x + 6;
        const oy = y + 5;
        b.rect(shade(s.wall, 0.93), x, y, 1, sp);
        b.rect(s.trim, ox - 1, oy - 1, w + 2, h + 2);
        b.rect(this.glass(roll), ox, oy, w, h);
        b.rect(mix(this.glass(roll), 0xffffff, 0.25), ox, oy, w, 1);
        b.rect(s.trim, ox + Math.round(w * 0.38), oy, 1, h);
        if (s.balconies && ((hash3(this.seed, x & 1023, 3) & 3) !== 0 || (roll & 7) === 0)) {
          b.rect(s.accent, ox - 3, oy + h - 4, w + 6, 6);
          b.rect(mix(s.accent, 0xffffff, 0.35), ox - 3, oy + h - 4, w + 6, 1);
          b.rect(s.dark, ox - 3, oy + h + 2, w + 6, 1);
        }
        break;
      }
      case 'small': {
        if (roll > s.fill * 255) return;
        const ox = x + ((bay - 6) >> 1) + ((roll >> 3) % 3) - 1;
        const oy = y + 7;
        b.rect(s.trim, ox - 1, oy - 1, 8, 1);
        b.rect(this.glass(roll), ox, oy, 6, 9);
        b.rect(s.dark, ox + 3, oy, 1, 9);
        b.rect(s.trim, ox - 1, oy + 9, 8, 1);
        if ((roll & 7) < 2) {
          b.rect(s.accent, ox - 2, oy, 2, 9);
          b.rect(s.accent, ox + 6, oy, 2, 9);
        }
        break;
      }
      case 'ribbon': {
        if (((roll >> 2) & 255) > s.fill * 255 && storey !== this.storeys - 1) return;
        b.rect(this.glass(roll), x, y + 9, bay, sp - 18);
        b.rect(s.trim, x, y + 8, bay, 1);
        b.rect(s.dark, x, y + sp - 9, bay, 1);
        b.rect(s.trim, x, y + 9, 1, sp - 18);
        break;
      }
      case 'curtain': {
        const g = s.glass;
        // long diagonal streaks of lighter panes, as a glass wall mirrors the sky
        const streak = (x * 3 + y * 5) >> 6;
        const tone = g[(streak + (roll > 200 ? 1 : 0) + (roll < 24 ? 2 : 0)) % g.length] ?? s.wall;
        b.rect(s.dark, x, y, bay, 5);
        b.rect(tone, x + 1, y + 5, bay - 1, sp - 5);
        b.rect(mix(tone, s.trim, 0.35), x, y + 5, 1, sp - 5);
        b.rect(mix(tone, 0xffffff, 0.3), x + 1, y + 5, bay - 1, 1);
        break;
      }
      default:
    }
  }

  /** An opening with a rounded head and a light frame. */
  private arch(x: number, y: number, w: number, h: number, fill: Rgb, frame: Rgb): void {
    const b = this.brush;
    b.rect(frame, x - 1, y + 1, w + 2, h - 1);
    b.rect(frame, x, y, w, 1);
    b.rect(frame, x + 1, y - 1, w - 2, 1);
    b.rect(fill, x, y + 2, w, h - 2);
    b.rect(fill, x + 1, y + 1, w - 2, 1);
    b.rect(fill, x + 2, y, w - 4, 1);
    b.rect(mix(fill, 0xffffff, 0.22), x + 1, y + 2, w - 2, 1);
  }

  /** An iron balcony rail on a slab. */
  private railing(x: number, y: number, w: number): void {
    const s = this.spec;
    const b = this.brush;
    b.rect(0x33323c, x, y, w, 1);
    for (let i = x; i < x + w; i += 2) b.rect(0x33323c, i, y + 1, 1, 4);
    b.rect(s.trim, x - 1, y + 5, w + 2, 2);
    b.rect(s.dark, x, y + 7, w, 1);
  }

  /** A closed timber balcony with a row of small panes, one storey above the street. */
  private woodBalcony(start: number, bay: number, count: number, wallIndex: number): void {
    const s = this.spec;
    const b = this.brush;
    const roll = this.roll(wallIndex, 99, 0);
    if ((roll & 3) === 0) return;
    const span = Math.min(count, 2 + (roll % 2));
    const first = (roll >> 2) % (count - span + 1);
    const x = start + first * bay + 2;
    const w = span * bay - 4;
    const y = this.groundTop - s.storeyPx + 4;
    const h = s.storeyPx - 7;
    b.rect(s.accent, x, y, w, h);
    b.rect(shade(s.accent, 0.72), x, y, w, 1);
    b.rect(shade(s.accent, 0.72), x, y + h - 1, w, 1);
    for (let px = x + 2; px + 3 <= x + w - 1; px += 5) b.rect(0x33393f, px, y + 3, 3, 7);
    b.rect(shade(s.wall, 0.7), x + 1, y + h, w - 2, 1);
    b.rect(shade(s.accent, 0.6), x + 2, y + h, 2, 3);
    b.rect(shade(s.accent, 0.6), x + w - 4, y + h, 2, 3);
  }

  private ground(
    x0: number,
    width: number,
    start: number,
    bay: number,
    count: number,
    wallIndex: number,
  ): void {
    const s = this.spec;
    const b = this.brush;
    const top = this.groundTop;
    const h = this.groundPx;
    if (h < 10) return;
    if (s.ground === 'posts') {
      b.rect(shade(s.wall, 0.42), x0, top + 3, width, h - 3);
      for (let x = x0; x < x0 + width; x += s.bayPx) b.rect(s.wall, x, top + 3, 2, h - 3);
      b.rect(s.wall, x0 + width - 2, top + 3, 2, h - 3);
      return;
    }
    const door = count > 0 ? this.roll(wallIndex, 77, 1) % count : -1;
    const wantsDoor = (this.roll(wallIndex, 78, 1) & 3) !== 0 || count >= 4;
    for (let i = 0; i < count; i++) {
      const x = start + i * bay;
      const roll = this.roll(wallIndex, i, 200);
      const isDoor = wantsDoor && i === door;
      switch (s.ground) {
        case 'arcade': {
          const w = bay - 8;
          this.arch(x + 4, top + 5, w, h - 5, shade(s.wall, 0.3), s.trim);
          if (w >= 10)
            b.rect(
              this.glass(roll),
              x + 7,
              top + Math.round(h * 0.45),
              w - 6,
              h - Math.round(h * 0.45),
            );
          break;
        }
        case 'shop': {
          b.rect(s.dark, x + 2, top + 6, bay - 4, h - 8);
          b.rect(this.glass(roll), x + 3, top + 7, bay - 6, h - 10);
          b.rect(mix(this.glass(roll), 0xffffff, 0.25), x + 3, top + 7, bay - 6, 1);
          if (isDoor) b.rect(s.dark, x + (bay >> 1), top + 7, 1, h - 9);
          if ((roll & 3) !== 0) {
            b.rect(s.accent, x + 1, top + 3, bay - 2, 3);
            b.rect(shade(s.accent, 0.7), x + 1, top + 6, bay - 2, 1);
          }
          break;
        }
        case 'curtain': {
          const tone = this.glass(roll >> 1);
          b.rect(s.dark, x, top, bay, 4);
          b.rect(shade(tone, 0.82), x + 1, top + 4, bay - 1, h - 6);
          b.rect(mix(tone, s.trim, 0.35), x, top + 4, 1, h - 6);
          if (isDoor) b.rect(s.accent, x + 2, top + h - 20, bay - 3, 1);
          break;
        }
        case 'doors': {
          if (isDoor) {
            const w = Math.max(6, Math.min(10, bay - 10));
            const dh = Math.min(h - 5, 18);
            this.arch(x + ((bay - w) >> 1), this.bottom - dh, w, dh, s.accent, s.trim);
            b.rect(shade(s.accent, 0.7), x + (bay >> 1), this.bottom - dh + 2, 1, dh - 2);
          } else if (s.windows === 'small') {
            if (roll < 110) {
              b.rect(this.glass(roll), x + ((bay - 5) >> 1), top + 6, 5, 7);
              b.rect(s.trim, x + ((bay - 5) >> 1) - 1, top + 13, 7, 1);
            }
          } else if (s.windows === 'rect') {
            const w = bay - 12;
            b.rect(s.trim, x + 5, top + 5, w + 2, 13);
            b.rect(this.glass(roll), x + 6, top + 6, w, 11);
            b.rect(s.trim, x + 6 + Math.round(w * 0.38), top + 6, 1, 11);
          } else if (s.windows === 'arch') {
            const w = Math.max(6, Math.min(12, Math.round(bay * 0.42) & ~1));
            const wh = Math.min(h - 10, 16);
            const ox = x + ((bay - w) >> 1);
            this.arch(ox, top + 5, w, wh, this.glass(roll), s.trim);
            b.rect(s.dark, ox + (w >> 1) - 1 + (w & 1), top + 6, 1, wh - 1);
            b.rect(s.trim, ox - 2, top + 5 + wh, w + 4, 1);
          }
          break;
        }
        default:
      }
    }
  }
}
