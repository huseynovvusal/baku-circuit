import { css, mix, shade, type Rgb } from '@/core/color';
import { hash3, mulberry32 } from '@/core/rng';
import { makeSurface } from '../canvas';
import { storeyLayout } from './BuildingPlan';
import type { FacadeSpec } from './skins';

/**
 * Facades are laid out in units of 1/8 m (the coarse grid of the scenery models) and painted `q` texels to
 * the unit, so half units are single texels at full detail.
 */
/** Walls up to this height (units) are painted whole; taller ones repeat a block of storeys. */
const FULL_BAKE = 320;
/** Storeys in the repeated block of a tall wall. */
const BLOCK_STOREYS = 8;
/** Clear texels between two walls in the strip. */
const GUTTER = 2;

const IRON: Rgb = 0x2e2d38;
const LEAVES: readonly Rgb[] = [0x3f6b34, 0x4f7f3c, 0x5c9146, 0x355a2e];

/** Fills rectangles given in units from the top left corner of the current wall, on whole texels. */
class Brush {
  /** texel column where the current wall starts */
  ox = 0;
  private last = -1;

  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly q: number,
  ) {}

  rect(colour: Rgb, x: number, y: number, w: number, h: number): void {
    const q = this.q;
    const x0 = Math.round(x * q);
    const x1 = Math.round((x + w) * q);
    const y0 = Math.round(y * q);
    const y1 = Math.round((y + h) * q);
    if (x1 <= x0 || y1 <= y0) return;
    if (colour !== this.last) {
      this.ctx.fillStyle = css(colour);
      this.last = colour;
    }
    // row 0 of the strip is kept clear
    this.ctx.fillRect(this.ox + x0, 1 + y0, x1 - x0, y1 - y0);
  }

  /** Forget the colour after something else changed the fill style. */
  reset(): void {
    this.last = -1;
  }
}

/**
 * All walls of one block painted side by side in one image, as if the outline were unrolled: wall 0 on the
 * left, each wall as long as it is in the world. One clear row above and one below keep the top and bottom
 * edges hard when a wall is drawn sheared.
 */
export class FacadeStrip {
  readonly bytes: number;

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** where each wall starts in the strip, texels */
    private readonly offsets: Float32Array,
    /** height of the real wall, texels */
    readonly wallTx: number,
    private readonly corniceTx: number,
    private readonly storeyTx: number,
    /** upper storeys of the real wall and of the painted image */
    private readonly upper: number,
    private readonly baked: number,
    private readonly groundTx: number,
  ) {
    this.bytes = canvas.width * canvas.height * 4;
  }

  /**
   * Draw the stretch u0..u1 (texels along the wall) of a wall. The context must be set up so that x runs
   * along the wall, y straight down, and the origin is the top of the wall where it starts.
   */
  drawWall(ctx: CanvasRenderingContext2D, edge: number, u0: number, u1: number): void {
    const sx = (this.offsets[edge] ?? 0) + u0;
    const w = u1 - u0;
    const img = this.canvas;
    if (this.baked === this.upper) {
      ctx.drawImage(img, sx, 0, w, this.wallTx + 2, u0, -1, w, this.wallTx + 2);
      return;
    }
    // a tall wall: the top with its block of storeys, the block again as often as needed, the ground floor
    const block = this.baked * this.storeyTx;
    const top = 1 + this.corniceTx + block;
    ctx.drawImage(img, sx, 0, w, top, u0, -1, w, top);
    let y = this.corniceTx + block;
    for (let left = this.upper - this.baked; left > 0; left -= this.baked) {
      const rows = Math.min(left, this.baked) * this.storeyTx;
      ctx.drawImage(img, sx, 1 + this.corniceTx, w, rows, u0, y, w, rows);
      y += rows;
    }
    ctx.drawImage(img, sx, top, w, this.groundTx + 1, u0, y, w, this.groundTx + 1);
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
        if (r < 0.06) tile.ctx.fillStyle = 'rgba(0,0,0,0.06)';
        else if (r < 0.11) tile.ctx.fillStyle = 'rgba(255,255,255,0.09)';
        else continue;
        tile.ctx.fillRect(x, y, 1, 1);
      }
    this.speckle = tile.canvas;
  }

  /** Texels a strip would take, for choosing the detail level before painting. */
  static cost(perimeterUnits: number, wallUnits: number, spec: FacadeSpec, q: number): number {
    const fit = storeyLayout(wallUnits, spec.storeyPx, spec.cornicePx, spec.minGroundPx);
    const baked = wallUnits <= FULL_BAKE ? fit.upper : Math.min(fit.upper, BLOCK_STOREYS);
    return perimeterUnits * q * (spec.cornicePx + baked * spec.storeyPx + fit.groundPx) * q;
  }

  /**
   * @param lengths wall lengths in texels, in outline order
   * @param wallUnits wall height in units of 1/8 m
   * @param q texels per unit
   */
  paint(
    lengths: ArrayLike<number>,
    wallUnits: number,
    spec: FacadeSpec,
    seed: number,
    q: number,
  ): FacadeStrip {
    const job = this.begin(lengths, wallUnits, spec, seed, q);
    job.step(Infinity);
    return job.strip;
  }

  /**
   * Start painting a strip: the image is made and filled with the plain wall, the walls themselves are
   * painted by `step`, a few at a time, so a big building can be painted over several frames.
   */
  begin(
    lengths: ArrayLike<number>,
    wallUnits: number,
    spec: FacadeSpec,
    seed: number,
    q: number,
  ): FacadeJob {
    const fit = storeyLayout(wallUnits, spec.storeyPx, spec.cornicePx, spec.minGroundPx);
    const baked = wallUnits <= FULL_BAKE ? fit.upper : Math.min(fit.upper, BLOCK_STOREYS);
    const height = (spec.cornicePx + baked * spec.storeyPx + fit.groundPx) * q;
    const offsets = new Float32Array(lengths.length);
    let width = GUTTER;
    for (let i = 0; i < lengths.length; i++) {
      offsets[i] = width;
      width += Math.ceil(lengths[i] ?? 0) + GUTTER;
    }
    const surface = makeSurface(width, height + 2);
    const ctx = surface.ctx;
    // the wall colour runs through the gutters, so a sample that lands just past a wall end still is wall
    ctx.fillStyle = css(spec.wall);
    ctx.fillRect(0, 1, width, height);
    const pattern = ctx.createPattern(this.speckle, 'repeat');
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 1, width, height);
    }
    const wall = new WallPainter(new Brush(ctx, q), spec, seed, baked, fit.groundPx);
    const strip = new FacadeStrip(
      surface.canvas,
      offsets,
      wallUnits * q,
      spec.cornicePx * q,
      spec.storeyPx * q,
      fit.upper,
      baked,
      fit.groundPx * q,
    );
    return new FacadeJob(wall, lengths, offsets, q, strip);
  }
}

/** A strip that is being painted, wall after wall. */
export class FacadeJob {
  private next = 0;

  constructor(
    private readonly painter: WallPainter,
    private readonly lengths: ArrayLike<number>,
    private readonly offsets: Float32Array,
    private readonly q: number,
    readonly strip: FacadeStrip,
  ) {}

  get done(): boolean {
    return this.next >= this.lengths.length;
  }

  /** Paint walls until at least `texels` columns are done, or all of them; always at least one wall. */
  step(texels: number): void {
    let painted = 0;
    while (this.next < this.lengths.length) {
      const i = this.next++;
      const len = this.lengths[i] ?? 0;
      this.painter.paint(this.offsets[i] ?? 0, Math.max(1, Math.round(len)) / this.q, i);
      painted += len;
      if (!(painted < texels)) return;
    }
  }
}

/** Paints one wall after another into a strip. All sizes here are units; y = 0 is the top of the wall. */
class WallPainter {
  private readonly groundTop: number;
  private readonly bottom: number;
  private wallIndex = 0;
  private width = 0;

  constructor(
    private readonly brush: Brush,
    private readonly spec: FacadeSpec,
    private readonly seed: number,
    private readonly storeys: number,
    private readonly groundPx: number,
  ) {
    this.groundTop = spec.cornicePx + storeys * spec.storeyPx;
    this.bottom = this.groundTop + groundPx;
  }

  /** @param width length of the wall in units */
  paint(originTexel: number, width: number, wallIndex: number): void {
    const s = this.spec;
    const b = this.brush;
    b.ox = originTexel;
    this.wallIndex = wallIndex;
    this.width = width;
    const curtain = s.windows === 'curtain';
    const bay = Math.min(s.bayPx, Math.max(8, width - 6));
    const margin = curtain ? 0 : 5;
    const count = curtain
      ? Math.ceil(width / bay)
      : width >= 14
        ? Math.max(0, Math.floor((width - 2 * margin) / bay))
        : 0;
    const start = curtain ? 0 : Math.floor((width - count * bay) / 2);
    if (s.courses) this.courses();
    if (s.ivy && width >= 28 && (this.roll(201, 0) & 7) < 2) this.ivy();
    if (s.carpet) this.carpet();
    for (let storey = 0; storey < this.storeys; storey++) {
      const y = s.cornicePx + storey * s.storeyPx;
      if (s.windows === 'rect') {
        // floor slab line of a panel block
        b.rect(shade(s.wall, 0.9), 0, y, width, 0.5);
        if ((this.roll(storey, 300) & 3) === 0 && count > 1) this.aircon(start + bay - 3, y + 15);
      }
      for (let i = 0; i < count; i++)
        this.window(start + i * bay, y, bay, this.roll(i, storey), storey);
    }
    if (s.windows === 'rect' && this.storeys > 2 && count > 2)
      b.rect(
        shade(s.wall, 0.72),
        start + count * bay + 1,
        s.cornicePx,
        0.5,
        this.bottom - s.cornicePx,
      );
    if (s.windows === 'loggia') this.loggia(start, bay, count);
    if (s.woodBalconies && this.storeys > 0 && count >= 2) this.woodBalcony(start, bay, count);
    if (s.pilasters && this.storeys > 0)
      for (let i = 0; i <= count; i++) this.pilaster(start + i * bay);
    this.ground(start, bay, count);
    this.frame();
    if (s.courses && width >= 20 && !s.crenels) this.quoins();
  }

  /** A number in 0..255 for one opening of the current wall. */
  private roll(bayIndex: number, storey: number): number {
    return hash3(this.seed + this.wallIndex * 131, bayIndex, storey + 17) & 255;
  }

  private glass(roll: number): Rgb {
    const g = this.spec.glass;
    return g[roll % g.length] ?? 0x404a58;
  }

  /** Cornice, the band over the ground floor and the plinth. */
  private frame(): void {
    const s = this.spec;
    const b = this.brush;
    const width = this.width;
    const c = s.cornicePx;
    if (s.crenels) {
      // merlons with dark gaps between them, and arrow slits lower down
      for (let x = 0; x < width; x += 9) {
        b.rect(s.trim, x, 0, Math.min(6, width - x), c - 1);
        b.rect(shade(s.trim, 0.9), x, c - 2, Math.min(6, width - x), 1);
        b.rect(s.dark, x + 6, 0, Math.min(3, Math.max(0, width - x - 6)), c - 1);
      }
      b.rect(s.dark, 0, c - 1, width, 0.5);
      b.rect(shade(s.wall, 0.86), 0, c - 0.5, width, 1);
      for (let x = 13; x + 2 < width; x += 27) {
        b.rect(s.dark, x, c + 12, 1, 6);
        b.rect(shade(s.wall, 1.08), x + 1, c + 12, 0.5, 6);
      }
    } else if (c > 0) {
      b.rect(s.trim, 0, 0, width, c - 1);
      b.rect(mix(s.trim, 0xffffff, 0.35), 0, 0, width, 0.5);
      b.rect(shade(s.trim, 0.9), 0, c - 2, width, 0.5);
      b.rect(s.dark, 0, c - 1, width, 1);
      b.rect(shade(s.wall, 0.86), 0, c, width, 1);
      if (c >= 5) for (let x = 0.5; x < width; x += 1.5) b.rect(s.dark, x, c - 3, 0.5, 1);
    }
    if (this.storeys > 0 && s.windows !== 'curtain' && s.ground !== 'plain') {
      b.rect(s.trim, 0, this.groundTop - 0.5, width, 1.5);
      b.rect(shade(s.wall, 0.78), 0, this.groundTop + 1, width, 0.5);
    }
    if (s.ground !== 'posts' && this.groundPx > 6) {
      b.rect(shade(s.wall, 0.84), 0, this.bottom - 3, width, 3);
      b.rect(shade(s.wall, 0.94), 0, this.bottom - 3, width, 0.5);
      b.rect(shade(s.wall, 0.68), 0, this.bottom - 0.5, width, 0.5);
    }
  }

  /** Limestone ashlar: faint bed joints all the way up, staggered blocks on the ground floor. */
  private courses(): void {
    const b = this.brush;
    const s = this.spec;
    const width = this.width;
    const faint = shade(s.wall, 0.95);
    const joint = shade(s.wall, 0.88);
    for (let y = s.cornicePx + 3; y < this.groundTop; y += 3) b.rect(faint, 0, y, width, 0.5);
    let row = 0;
    for (let y = this.groundTop + 3; y < this.bottom - 3; y += 3, row++) {
      b.rect(joint, 0, y, width, 0.5);
      for (let x = row & 1 ? 3 : 0; x < width; x += 6) b.rect(joint, x, y - 3, 0.5, 3);
    }
  }

  /** Dressed corner stones at both ends of the wall. */
  private quoins(): void {
    const b = this.brush;
    const s = this.spec;
    const tone = mix(s.wall, s.trim, 0.6);
    const line = shade(s.wall, 0.82);
    let k = 0;
    for (let y = s.cornicePx + 1; y + 3 <= this.bottom - 3; y += 3, k++) {
      const w = k & 1 ? 2 : 3;
      b.rect(tone, 0, y, w, 2.5);
      b.rect(line, 0, y + 2.5, w, 0.5);
      b.rect(tone, this.width - w, y, w, 2.5);
      b.rect(line, this.width - w, y + 2.5, w, 0.5);
    }
  }

  /** A creeper climbing from the ground at one end of the wall. Windows are painted over it later. */
  private ivy(): void {
    const b = this.brush;
    const roll = this.roll(202, 1);
    const span = Math.min(this.width - 4, 14 + (roll % 20));
    const left = roll & 64 ? 2 : this.width - span - 2;
    const reach = Math.min(this.bottom - this.spec.cornicePx - 4, 18 + ((roll >> 2) % 40));
    for (let x = 0; x < span; x += 0.5) {
      // tallest near the middle of the patch, ragged at the top
      const t = 1 - Math.abs((x / span) * 2 - 1);
      const top = reach * (0.35 + 0.65 * t) * (0.8 + (hash3(this.seed, x * 2, 7) & 63) / 160);
      for (let y = 0; y < top; y += 0.5) {
        const h = hash3(this.seed + this.wallIndex, x * 2 + 1000, y * 2);
        if ((h & 15) < (y > top - 3 ? 9 : 3)) continue;
        b.rect(LEAVES[(h >> 4) & 3] ?? 0x3f6b34, left + x, this.bottom - 3 - y, 0.5, 0.5);
      }
    }
  }

  /** Bands of woven ornament across the whole wall. */
  private carpet(): void {
    const s = this.spec;
    const b = this.brush;
    const width = this.width;
    const top = s.cornicePx;
    const h = this.groundTop - top;
    if (h < 12) return;
    const band = Math.max(4, Math.round(h * 0.16));
    b.rect(s.accent, 0, top + 2, width, band);
    b.rect(s.accent, 0, top + h - band - 2, width, band);
    b.rect(s.dark, 0, top + 2 + band, width, 0.5);
    b.rect(s.dark, 0, top + h - band - 2.5, width, 0.5);
    const mid = top + (h >> 1);
    const r = Math.max(3, Math.min(9, (h - 2 * band - 10) >> 1));
    for (let cx = r + 2; cx + r < width; cx += 2 * r + 4)
      for (let k = -r; k <= r; k += 0.5) {
        const half = r - Math.abs(k);
        b.rect(s.accent, cx - half, mid + k, 2 * half + 0.5, 0.5);
        if (half > 2) b.rect(s.trim, cx - half + 2, mid + k, 2 * half - 3.5, 0.5);
        if (half > 4) b.rect(s.dark, cx - half + 4, mid + k, 2 * half - 7.5, 0.5);
        if (half > 6) b.rect(s.accent, cx - half + 6, mid + k, 2 * half - 11.5, 0.5);
      }
    for (let x = 1; x < width - 1; x += 2) {
      const up = Math.floor(x / 2) & 1 ? 0.5 : 0;
      b.rect(s.trim, x, top + 2 + (band >> 1) - up, 1, 0.5);
      b.rect(s.trim, x, top + h - 2 - (band >> 1) - 1 + up, 1, 0.5);
    }
  }

  private window(x: number, y: number, bay: number, roll: number, storey: number): void {
    const s = this.spec;
    const b = this.brush;
    const sp = s.storeyPx;
    switch (s.windows) {
      case 'arch': {
        const w = Math.max(6, Math.min(12, Math.round(bay * 0.42) & ~1));
        const h = sp - 9;
        const ox = x + ((bay - w) >> 1);
        const oy = y + 4;
        this.arch(ox, oy, w, h, this.glass(roll), s.trim);
        this.glazing(ox, oy, w, h, true);
        // keystone, sill and the shadow under it
        b.rect(s.trim, ox + w / 2 - 1, oy - 2, 2, 1.5);
        b.rect(s.trim, ox - 2, oy + h, w + 4, 1);
        b.rect(shade(s.wall, 0.76), ox - 1.5, oy + h + 1, w + 3, 0.5);
        const top = storey === 0 && this.storeys > 2;
        const french = s.balconies && (top || ((roll & 7) < 3 && storey < this.storeys - 1));
        if (french) this.stoneBalcony(ox - 3, oy + h + 0.5, w + 6);
        break;
      }
      case 'rect': {
        const w = bay - 12;
        const h = 12;
        const ox = x + 6;
        const oy = y + 5;
        const glass = this.glass(roll);
        b.rect(s.trim, ox - 1, oy - 1, w + 2, h + 2);
        b.rect(glass, ox, oy, w, h);
        b.rect(mix(glass, 0xffffff, 0.22), ox, oy, w, 0.5);
        b.rect(mix(glass, 0xffffff, 0.12), ox + 0.5, oy + 1, w * 0.38 - 1, h * 0.4);
        b.rect(s.trim, ox + Math.round(w * 0.38), oy, 0.5, h);
        b.rect(s.trim, ox, oy + 3.5, Math.round(w * 0.38), 0.5);
        if ((roll & 31) === 5) b.rect(0xd9c9a0, ox + 0.5, oy + 0.5, w - 1, h * 0.6);
        b.rect(shade(s.wall, 0.8), ox - 1, oy + h + 1, w + 2, 0.5);
        if (
          s.balconies &&
          ((hash3(this.seed, Math.round(x) & 1023, 3) & 3) !== 0 || (roll & 7) === 0)
        ) {
          const by = oy + h - 4;
          b.rect(s.accent, ox - 3, by, w + 6, 6);
          b.rect(mix(s.accent, 0xffffff, 0.35), ox - 3, by, w + 6, 0.5);
          for (let px = ox - 1; px < ox + w + 2; px += 3)
            b.rect(shade(s.accent, 0.86), px, by + 1, 0.5, 5);
          b.rect(IRON, ox - 3, by - 1.5, w + 6, 0.5);
          b.rect(IRON, ox - 3, by - 1.5, 0.5, 1.5);
          b.rect(IRON, ox + w + 2.5, by - 1.5, 0.5, 1.5);
          b.rect(s.dark, ox - 3, by + 6, w + 6, 1);
        }
        break;
      }
      case 'small': {
        if (roll > s.fill * 255) return;
        const ox = x + ((bay - 6) >> 1) + ((roll >> 3) % 3) - 1;
        const oy = y + 7;
        const glass = this.glass(roll);
        b.rect(shade(s.wall, 0.8), ox - 1, oy - 0.5, 8, 10.5);
        b.rect(s.trim, ox - 1.5, oy - 1.5, 9, 1);
        b.rect(glass, ox, oy, 6, 9);
        b.rect(mix(glass, 0xffffff, 0.18), ox + 0.5, oy + 0.5, 2, 3);
        b.rect(s.accent, ox + 2.75, oy, 0.5, 9);
        b.rect(s.accent, ox, oy + 3, 6, 0.5);
        b.rect(s.trim, ox - 1.5, oy + 9, 9, 1);
        b.rect(shade(s.wall, 0.76), ox - 1, oy + 10, 8, 0.5);
        if ((roll & 7) < 2) {
          // wooden shutters, folded back
          for (const sx of [ox - 2.5, ox + 6.5]) {
            b.rect(s.accent, sx, oy, 2, 9);
            for (let k = 1; k < 9; k += 1.5) b.rect(shade(s.accent, 0.75), sx, oy + k, 2, 0.5);
          }
        }
        break;
      }
      case 'ribbon': {
        if (((roll >> 2) & 255) > s.fill * 255 && storey !== this.storeys - 1) return;
        const glass = this.glass(roll);
        b.rect(glass, x, y + 9, bay, sp - 18);
        b.rect(mix(glass, 0xffffff, 0.2), x, y + 9, bay, 0.5);
        b.rect(s.trim, x, y + 8, bay, 1);
        b.rect(s.dark, x, y + sp - 9, bay, 0.5);
        for (let px = x; px < x + bay; px += 4) b.rect(s.trim, px, y + 9, 0.5, sp - 18);
        break;
      }
      case 'curtain': {
        const g = s.glass;
        // long diagonal streaks of lighter panes, as a glass wall mirrors the sky
        const streak = (Math.round(x) * 3 + Math.round(y) * 5) >> 6;
        const tone = g[(streak + (roll > 200 ? 1 : 0) + (roll < 24 ? 2 : 0)) % g.length] ?? s.wall;
        b.rect(s.dark, x, y, bay, 4);
        b.rect(shade(s.dark, 1.15), x, y + 0.5, bay, 0.5);
        b.rect(tone, x, y + 4, bay, sp - 4);
        b.rect(mix(tone, 0xffffff, 0.28), x + 0.5, y + 4, bay - 0.5, 0.5);
        b.rect(mix(tone, 0xffffff, 0.1), x + 1, y + 5, bay * 0.3, sp - 7);
        b.rect(mix(tone, s.trim, 0.55), x, y, 0.5, sp);
        break;
      }
      default:
    }
  }

  /**
   * Giant arches from under the cornice to the foot of the wall, one per bay, on stone piers with half
   * columns. The storeys behind show through each arch as slab lines and glazing in the shade of the vault.
   */
  private loggia(start: number, bay: number, count: number): void {
    const s = this.spec;
    const b = this.brush;
    const top = s.cornicePx + 4;
    const bottom = this.bottom - 2;
    const pier = Math.max(5, Math.round(bay * 0.26));
    const w = bay - pier;
    const r = w / 2;
    const recess = shade(s.wall, 0.42);
    const slab = shade(s.wall, 0.58);
    for (let i = 0; i < count; i++) {
      const x = start + i * bay + pier / 2;
      this.arch(x, top, w, bottom - top, recess, s.trim);
      // the storeys inside: a slab line, then a window wall up to the next slab
      for (let y = top + r + 1; y + 8 < bottom; y += s.storeyPx) {
        const h = Math.min(s.storeyPx - 6, bottom - y - 4);
        const glass = this.glass(this.roll(i, Math.round(y)));
        b.rect(slab, x, y, w, 1);
        b.rect(shade(glass, 0.82), x + 2, y + 3, w - 4, h);
        b.rect(mix(glass, 0xffffff, 0.15), x + 2, y + 3, w - 4, 0.5);
        for (let k = 1; k < 3; k++) b.rect(slab, x + 2 + ((w - 4) * k) / 3, y + 3, 0.5, h);
      }
      // a stone balustrade across the foot of the arch
      b.rect(s.trim, x, bottom - 6, w, 1);
      for (let px = x + 1; px < x + w - 0.5; px += 2)
        b.rect(shade(s.trim, 0.9), px, bottom - 5, 1, 4);
      // keystone
      b.rect(s.trim, x + r - 1.5, top - 2, 3, 3);
    }
    // half columns on the piers: shaft, capital, base
    for (let i = 0; i <= count; i++) {
      const px = start + i * bay;
      b.rect(s.trim, px - 1.5, top + 2, 3, bottom - top - 2);
      b.rect(shade(s.trim, 0.84), px + 0.75, top + 2, 0.75, bottom - top - 2);
      b.rect(s.trim, px - 2.5, top, 5, 2);
      b.rect(shade(s.trim, 0.8), px - 2.5, top + 2, 5, 0.5);
      b.rect(s.trim, px - 2.5, bottom - 2, 5, 2);
    }
  }

  /** An opening with a round head and a light frame. x, y is the top left of the glass. */
  private arch(x: number, y: number, w: number, h: number, fill: Rgb, frame: Rgb): void {
    const b = this.brush;
    const r = w / 2;
    for (let t = 0; t < r; t += 0.5) {
      const half = Math.sqrt(r * r - (r - t - 0.5) * (r - t - 0.5));
      b.rect(frame, x + r - half - 1, y + t - 1, 2 * half + 2, 1.5);
    }
    b.rect(frame, x - 1, y + r - 0.5, w + 2, h - r + 0.5);
    for (let t = 0; t < r; t += 0.5) {
      const half = Math.sqrt(r * r - (r - t - 0.5) * (r - t - 0.5));
      b.rect(fill, x + r - half, y + t, 2 * half, 0.5);
    }
    b.rect(fill, x, y + r, w, h - r);
    b.rect(mix(fill, 0xffffff, 0.2), x + 1, y + r + 0.5, r - 1.5, (h - r) * 0.45);
    b.rect(shade(fill, 0.8), x, y + r, w, 0.5);
  }

  /** The bars of a casement window in an opening made by `arch`. */
  private glazing(x: number, y: number, w: number, h: number, light: boolean): void {
    const b = this.brush;
    const bar = light ? mix(this.spec.trim, 0x8a7a5a, 0.35) : this.spec.dark;
    const r = w / 2;
    b.rect(bar, x + r - 0.25, y + 0.5, 0.5, h - 0.5);
    b.rect(bar, x, y + r, w, 0.5);
    if (h - r > 8) b.rect(bar, x, y + r + (h - r) / 2, w, 0.5);
  }

  /** A stone slab on brackets with an iron rail. x, y is the top left of the slab. */
  private stoneBalcony(x: number, y: number, w: number): void {
    const s = this.spec;
    const b = this.brush;
    b.rect(s.trim, x, y, w, 1);
    b.rect(shade(s.trim, 0.82), x, y + 1, w, 0.5);
    b.rect(shade(s.wall, 0.72), x + 1, y + 1.5, 1, 1.5);
    b.rect(shade(s.wall, 0.72), x + w - 2, y + 1.5, 1, 1.5);
    b.rect(IRON, x, y - 5, w, 0.5);
    b.rect(IRON, x, y - 1, w, 0.5);
    for (let px = x; px <= x + w - 0.5; px += 1) b.rect(IRON, px, y - 5, 0.5, 5);
    for (let px = x + 2; px + 1.5 <= x + w - 2; px += 3) b.rect(IRON, px, y - 3.5, 1.5, 0.5);
  }

  /** A flat column between two bays, with a capital and a base. */
  private pilaster(x: number): void {
    const s = this.spec;
    const b = this.brush;
    const top = s.cornicePx;
    const h = this.storeys * s.storeyPx;
    b.rect(s.trim, x - 1, top, 2, h);
    b.rect(shade(s.trim, 0.88), x + 0.5, top, 0.5, h);
    b.rect(s.trim, x - 1.5, top + 1, 3, 1.5);
    b.rect(s.trim, x - 1.5, top + h - 2, 3, 1.5);
  }

  /** The outdoor box of an air conditioner. */
  private aircon(x: number, y: number): void {
    const b = this.brush;
    b.rect(0xd6d8da, x, y, 4, 3);
    b.rect(0x8f959b, x + 0.5, y + 0.5, 2, 2);
    b.rect(0x5a6068, x + 1, y + 1, 1, 1);
    b.rect(0x9aa0a6, x, y + 3, 4, 0.5);
  }

  /** A closed timber balcony with a row of small panes, one storey above the street. */
  private woodBalcony(start: number, bay: number, count: number): void {
    const s = this.spec;
    const b = this.brush;
    const roll = this.roll(99, 0);
    if ((roll & 3) === 0) return;
    const span = Math.min(count, 2 + (roll % 2));
    const first = (roll >> 2) % (count - span + 1);
    const x = start + first * bay + 2;
    const w = span * bay - 4;
    const y = this.groundTop - s.storeyPx + 4;
    const h = s.storeyPx - 7;
    const dark = shade(s.accent, 0.7);
    b.rect(s.accent, x, y, w, h);
    b.rect(mix(s.accent, 0xffffff, 0.2), x - 0.5, y - 1, w + 1, 1);
    b.rect(dark, x, y, w, 0.5);
    for (let px = x + 1; px + 3 <= x + w; px += 4) {
      b.rect(0x33393f, px, y + 2.5, 3, 7);
      b.rect(0x4c555e, px + 0.5, y + 3, 1, 2.5);
      b.rect(dark, px + 1.25, y + 2.5, 0.5, 7);
      b.rect(dark, px, y + 5.5, 3, 0.5);
    }
    // panelled apron and the brackets that carry it
    for (let px = x + 1; px + 3 <= x + w; px += 4) b.rect(dark, px, y + 11.5, 3, h - 13.5);
    b.rect(dark, x, y + h - 1, w, 1);
    b.rect(shade(s.wall, 0.7), x + 1, y + h, w - 2, 0.5);
    for (const bx of [x + 1.5, x + w - 3]) {
      b.rect(dark, bx, y + h, 1.5, 3);
      b.rect(dark, bx, y + h + 3, 0.5, 1);
    }
  }

  private ground(start: number, bay: number, count: number): void {
    const s = this.spec;
    const b = this.brush;
    const top = this.groundTop;
    const h = this.groundPx;
    const width = this.width;
    if (h < 10) return;
    if (s.ground === 'posts') {
      b.rect(shade(s.wall, 0.42), 0, top + 3, width, h - 3);
      for (let x = 0; x < width; x += s.bayPx) {
        b.rect(s.wall, x, top + 3, 2, h - 3);
        b.rect(shade(s.wall, 0.8), x + 1.5, top + 3, 0.5, h - 3);
      }
      b.rect(s.wall, width - 2, top + 3, 2, h - 3);
      return;
    }
    const door = count > 0 ? this.roll(77, 1) % count : -1;
    const wantsDoor = (this.roll(78, 1) & 3) !== 0 || count >= 4;
    for (let i = 0; i < count; i++) {
      const x = start + i * bay;
      const roll = this.roll(i, 200);
      const isDoor = wantsDoor && i === door;
      switch (s.ground) {
        case 'arcade': {
          const w = bay - 8;
          const ah = h - 6;
          this.arch(x + 4, top + 5, w, ah, shade(s.wall, 0.34), s.trim);
          // imposts where the arch springs
          b.rect(s.trim, x + 2.5, top + 5 + w / 2 - 1, 2, 1);
          b.rect(s.trim, x + bay - 4.5, top + 5 + w / 2 - 1, 2, 1);
          if (w >= 10) {
            const gy = top + 5 + Math.round(ah * 0.4);
            const glass = this.glass(roll);
            b.rect(shade(s.wall, 0.5), x + 6, gy - 1, w - 4, this.bottom - gy - 2);
            b.rect(glass, x + 6.5, gy, w - 5, this.bottom - gy - 3);
            b.rect(mix(glass, 0xffffff, 0.2), x + 6.5, gy, w - 5, 0.5);
            b.rect(shade(s.wall, 0.5), x + 4 + w / 2 - 0.25, gy, 0.5, this.bottom - gy - 3);
          }
          break;
        }
        case 'shop': {
          const glass = this.glass(roll);
          b.rect(s.dark, x + 2, top + 6, bay - 4, h - 9);
          b.rect(glass, x + 2.5, top + 6.5, bay - 5, h - 11);
          b.rect(mix(glass, 0xffffff, 0.25), x + 2.5, top + 6.5, bay - 5, 0.5);
          b.rect(mix(glass, 0xffffff, 0.1), x + 3.5, top + 8, (bay - 5) * 0.3, h - 15);
          b.rect(s.dark, x + 2, this.bottom - 6, bay - 4, 0.5);
          if (isDoor) {
            b.rect(s.dark, x + bay / 2 - 3, top + 8, 0.5, h - 11);
            b.rect(s.dark, x + bay / 2 + 2.5, top + 8, 0.5, h - 11);
            b.rect(0xd8c890, x + bay / 2 + 1.5, top + h / 2 + 2, 0.5, 2);
          } else b.rect(s.dark, x + bay / 2 - 0.25, top + 6.5, 0.5, h - 12);
          if ((roll & 3) !== 0) {
            // striped awning
            for (let px = x + 1; px < x + bay - 1; px += 2) {
              b.rect(s.accent, px, top + 2.5, 1, 3.5);
              b.rect(0xece6d6, px + 1, top + 2.5, 1, 3.5);
            }
            b.rect(shade(s.accent, 0.7), x + 1, top + 6, bay - 2, 0.5);
          } else b.rect(shade(s.accent, 0.9), x + 3, top + 3, bay - 6, 2.5);
          break;
        }
        case 'curtain': {
          const tone = this.glass(roll >> 1);
          b.rect(s.dark, x, top, bay, 4);
          b.rect(shade(tone, 0.8), x, top + 4, bay, h - 6);
          b.rect(mix(tone, s.trim, 0.55), x, top, 0.5, h - 2);
          b.rect(mix(tone, 0xffffff, 0.2), x + 0.5, top + 4, bay - 0.5, 0.5);
          if (isDoor) {
            b.rect(s.accent, x + 1, this.bottom - 21, bay - 1.5, 1);
            b.rect(shade(tone, 0.6), x + bay / 2, this.bottom - 20, 0.5, 18);
          }
          break;
        }
        case 'doors': {
          if (isDoor) this.door(x, bay);
          else if (s.windows === 'small') {
            if (roll < 110) {
              const ox = x + ((bay - 5) >> 1);
              b.rect(shade(s.wall, 0.8), ox - 0.5, top + 5.5, 6, 8);
              b.rect(this.glass(roll), ox, top + 6, 5, 7);
              b.rect(IRON, ox + 1.5, top + 6, 0.5, 7);
              b.rect(IRON, ox + 3.5, top + 6, 0.5, 7);
              b.rect(s.trim, ox - 1, top + 13, 7, 1);
            }
          } else if (s.windows === 'rect') {
            const w = bay - 12;
            const glass = this.glass(roll);
            b.rect(s.trim, x + 5, top + 5, w + 2, 13);
            b.rect(glass, x + 6, top + 6, w, 11);
            b.rect(mix(glass, 0xffffff, 0.2), x + 6, top + 6, w, 0.5);
            b.rect(s.trim, x + 6 + Math.round(w * 0.38), top + 6, 0.5, 11);
            for (let px = x + 6.5; px < x + 6 + w; px += 1.5) b.rect(IRON, px, top + 6, 0.5, 11);
          } else if (s.windows === 'arch') {
            const w = Math.max(6, Math.min(12, Math.round(bay * 0.42) & ~1));
            const wh = Math.min(h - 10, 16);
            const ox = x + ((bay - w) >> 1);
            this.arch(ox, top + 5, w, wh, this.glass(roll), s.trim);
            this.glazing(ox, top + 5, w, wh, true);
            b.rect(s.trim, ox - 2, top + 5 + wh, w + 4, 1);
            b.rect(shade(s.wall, 0.76), ox - 1.5, top + 6 + wh, w + 3, 0.5);
          }
          break;
        }
        default:
      }
    }
  }

  /** A panelled double door under a fanlight, with a step. */
  private door(x: number, bay: number): void {
    const s = this.spec;
    const b = this.brush;
    const w = Math.max(6, Math.min(10, bay - 10));
    const dh = Math.min(this.groundPx - 5, 19);
    const ox = x + ((bay - w) >> 1);
    const oy = this.bottom - dh - 1;
    const dark = shade(s.accent, 0.68);
    this.arch(ox, oy, w, dh, s.accent, s.trim);
    // fanlight in the arch
    const r = w / 2;
    for (let t = 1; t < r; t += 0.5) {
      const half = Math.sqrt(r * r - (r - t - 0.5) * (r - t - 0.5)) - 1;
      if (half > 0) b.rect(0x3a4250, ox + r - half, oy + t, 2 * half, 0.5);
    }
    b.rect(dark, ox, oy + r, w, 0.5);
    b.rect(dark, ox + r - 0.25, oy + r, 0.5, dh - r);
    for (const px of [ox + 1, ox + r + 0.75]) {
      b.rect(dark, px, oy + r + 1.5, r - 2, (dh - r) * 0.4);
      b.rect(dark, px, oy + r + 2.5 + (dh - r) * 0.4, r - 2, (dh - r) * 0.4 - 2);
    }
    b.rect(0xd8c890, ox + r + 0.5, oy + r + (dh - r) / 2, 0.5, 1);
    b.rect(shade(s.wall, 1.08), ox - 2, this.bottom - 1, w + 4, 1);
  }
}
