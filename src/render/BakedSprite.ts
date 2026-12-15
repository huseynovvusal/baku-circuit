import { TAU } from '@/core/math';
import type { VoxelModel } from '@/voxel/VoxelModel';
import { makeSurface } from './canvas';
import { OUTLINE_RGB, SHADOW_DX, SHADOW_DY, SQUASH } from './projection';

interface Atlas {
  /** the drawn part of every angle, packed tight (see packShelves) */
  readonly canvas: HTMLCanvasElement;
  /** size of the cell one angle was baked in, and the anchor (the model's ground centre) inside it */
  readonly cw: number;
  readonly ch: number;
  readonly ax: number;
  readonly ay: number;
  /**
   * Per angle, FRAME numbers: where its pixels sit in the canvas (x, y), where that box lay in its cell
   * (x, y) and its size (w, h). Only the box is kept: the empty corners of a turned model are most of a long
   * one's cell. w = 0: nothing drawn at that angle.
   */
  readonly frames: Int32Array;
}

/** Numbers per angle in Atlas.frames. */
const FRAME = 6;

const MAX_ATLAS_WIDTH = 2048;
/** Clear pixels between packed frames, so a sampler that reaches past a frame's edge finds nothing. */
const FRAME_GAP = 1;
/**
 * Turning the view by one baked angle moves the rim of a sprite by its radius times the step. Big scenery
 * gets more angles, so that jump stays near this many game pixels (Dustline Rally's small props jump
 * about 3 to 4)...
 */
const TARGET_STEP_PX = 4;
/**
 * ...as long as the grid of whole cells baked first stays under this many pixels (4 bytes each; the kept
 * atlas, packed from trimmed frames, is smaller); 128 angles at most.
 */
const MAX_ATLAS_PIXELS = 1_200_000;
const MAX_ANGLES = 128;
/**
 * Sprites asked to turn in 32 steps or more (signs, barriers, stands) get at least this many. Fewer asked
 * means a round or tiny thing: it keeps its count (round things should not follow the view at all).
 */
const MIN_TURNING_ANGLES = 64;

export interface BakeOptions {
  /**
   * false for round things (trees, bushes): they are drawn from the same side whatever way the camera
   * faces, so they never jump between baked angles while the view turns. Default true.
   */
  readonly followsView?: boolean;
}

/**
 * How many view angles to bake: at least `asked`, more for a big sprite while memory allows. Pure.
 * @param radiusPx the sprite's radius in game pixels
 * @param cellPixels pixels of one baked angle
 */
export function angleCount(asked: number, radiusPx: number, cellPixels: number): number {
  const smooth = Math.ceil((TAU * radiusPx) / TARGET_STEP_PX);
  const affordable = Math.floor(MAX_ATLAS_PIXELS / Math.max(1, cellPixels));
  // few angles asked means a round or tiny thing (trees, people): more would cost bake time for little
  if (asked < MIN_TURNING_ANGLES / 2) return asked;
  // a flat sign or board shears visibly between 32 angles, whatever its size
  return Math.max(asked, Math.min(MAX_ANGLES, Math.max(smooth, MIN_TURNING_ANGLES), affordable));
}

/**
 * A model stacked once for a fixed number of view angles. Drawing it later is a single drawImage.
 * Used for scenery, which never rolls or pitches.
 */
export class BakedSprite {
  private readonly body: Atlas;
  private readonly shadow: Atlas | null;
  /** the number of angles actually baked: `angles` or more, see angleCount */
  readonly baked: number;
  readonly followsView: boolean;

  /**
   * @param angles the fewest view angles to bake; big sprites get more
   * @param scale game pixels per voxel: 1 for a full-detail model, 2 for one on the coarse grid
   */
  constructor(
    readonly model: VoxelModel,
    readonly angles: number,
    private readonly scale = 1,
    options: BakeOptions = {},
  ) {
    this.followsView = options.followsView ?? true;
    const R = model.radius;
    // a sprite that does not follow the view only needs angles for variety between copies
    this.baked = this.followsView
      ? angleCount(angles, R * scale, (2 * R + 2) * (Math.ceil(2 * R * SQUASH) + model.n + 3))
      : angles;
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
  get reachDown(): number {
    return (this.body.ch - this.body.ay) * this.scale;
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
    const N = this.baked;
    let i = Math.round((angle / TAU) * N) % N;
    if (i < 0) i += N;
    const f = a.frames;
    const o = i * FRAME;
    const w = f[o + 4] ?? 0;
    const h = f[o + 5] ?? 0;
    if (w <= 0 || h <= 0) return;
    const k = this.scale;
    ctx.drawImage(
      a.canvas,
      f[o] ?? 0,
      f[o + 1] ?? 0,
      w,
      h,
      Math.round(sx) + ((f[o + 2] ?? 0) - a.ax) * k,
      Math.round(sy) + ((f[o + 3] ?? 0) - a.ay) * k,
      w * k,
      h * k,
    );
  }

  private bakeBody(): Atlas {
    const model = this.model;
    const { sw, sh, n, strip, radius: R } = model;
    const cw = 2 * R + 2;
    const ch = Math.ceil(2 * R * SQUASH) + n + 3;
    const ax = R + 1;
    const ay = ch - 2 - Math.ceil(R * SQUASH);
    const N = this.baked;
    const cols = Math.max(1, Math.min(N, Math.floor(MAX_ATLAS_WIDTH / cw)));
    const { canvas, ctx } = makeSurface(cols * cw, Math.ceil(N / cols) * ch);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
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
    const W = canvas.width;
    const { img, solid } = this.hardenAndOutline(ctx, W, canvas.height);
    const trim = trimCells(solid, W, N, cols, cw, ch);
    // the finished pixels go straight from the grid's image data to the packed atlas, row by row
    const { frames, out } = packLayout(trim, cw);
    const P = out.canvas.width;
    const packed = out.ctx.createImageData(P, out.canvas.height);
    eachFrame(frames, cols, cw, ch, (gx, gy, w, h, px, py) => {
      for (let r = 0; r < h; r++) {
        const from = ((gy + r) * W + gx) * 4;
        packed.data.set(img.data.subarray(from, from + w * 4), ((py + r) * P + px) * 4);
      }
    });
    out.ctx.putImageData(packed, 0, 0);
    free(canvas);
    return { canvas: out.canvas, frames, cw, ch, ax, ay };
  }

  /**
   * Make every pixel fully opaque or fully clear, then draw a dark line around the finished stack.
   * @returns the finished pixels (not put back on the canvas) and, per pixel, 1 where anything is drawn
   *   (body or outline)
   */
  private hardenAndOutline(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
  ): { img: ImageData; solid: Uint8Array } {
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
    for (let i = 0, p = 3; i < W * H; i++, p += 4) solid[i] = (d[p] ?? 0) > 0 ? 1 : 0;
    return { img, solid };
  }

  /** The black slices pushed sideways as they rise: a cast shadow on flat ground. */
  private bakeShadow(): Atlas {
    const model = this.model;
    const { sw, sh, n, radius: R, silhouette } = model;
    const cw = 2 * R + 2 + Math.ceil(n * SHADOW_DX) + 1;
    const ch = Math.ceil(2 * R * SQUASH) + 2 + Math.ceil(n * SHADOW_DY) + 1;
    const ax = R + 1;
    const ay = Math.ceil(R * SQUASH) + 1;
    const N = this.baked;
    const cols = Math.max(1, Math.min(N, Math.floor(MAX_ATLAS_WIDTH / cw)));
    const { canvas, ctx } = makeSurface(cols * cw, Math.ceil(N / cols) * ch);
    const step = n > 14 ? 2 : 1;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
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
    // the box comes from the geometry: reading back a big GPU canvas would stall the bake
    const trim = shadowTrim(N, model, step, cw, ch, ax, ay);
    const { frames, out } = packLayout(trim, cw);
    eachFrame(frames, cols, cw, ch, (gx, gy, w, h, px, py) =>
      out.ctx.drawImage(canvas, gx, gy, w, h, px, py, w, h),
    );
    free(canvas);
    return { canvas: out.canvas, frames, cw, ch, ax, ay };
  }
}

/**
 * Per angle, a box (x, y, w, h in the cell) sure to hold every pixel of the cast shadow: the filled box of
 * each slice drawn, turned and pushed sideways as bakeShadow does, plus a pixel for soft edges, clipped to the
 * cell. Needs no read back of the baked pixels. Pure.
 * @param step every how many slices one is drawn
 */
export function shadowTrim(
  count: number,
  model: Pick<VoxelModel, 'sw' | 'sh' | 'n' | 'bounds'>,
  step: number,
  cw: number,
  ch: number,
  ax: number,
  ay: number,
): Int16Array {
  const { sw, sh, n, bounds } = model;
  const out = new Int16Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const c = Math.cos(a);
    const s = Math.sin(a);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < n; k += step) {
      const [b0 = 0, b1 = 0, b2 = 0, b3 = 0] = bounds.subarray(k * 4, k * 4 + 4);
      if (b2 <= b0) continue;
      const dx = Math.round(k * SHADOW_DX);
      const dy = Math.round(k * SHADOW_DY);
      for (const u of [b0 - sw / 2, b2 - sw / 2])
        for (const v of [b1 - sh / 2, b3 - sh / 2]) {
          const x = c * u - s * v + dx;
          const y = (s * u + c * v) * SQUASH + dy;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    }
    if (x1 < x0) continue;
    const left = Math.max(0, Math.floor(ax + x0) - 1);
    const top = Math.max(0, Math.floor(ay + y0) - 1);
    const right = Math.min(cw, Math.ceil(ax + x1) + 1);
    const bottom = Math.min(ch, Math.ceil(ay + y1) + 1);
    if (right > left && bottom > top) out.set([left, top, right - left, bottom - top], i * 4);
  }
  return out;
}

/** Let go of a big scratch canvas now rather than at the next garbage collection. */
function free(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Where the trimmed boxes of a grid atlas go in a packed one (frame numbers, see Atlas), and the empty
 * packed canvas.
 * @param trim x, y, w, h per cell, as trimCells gives
 */
function packLayout(
  trim: Int16Array,
  cw: number,
): { frames: Int32Array; out: ReturnType<typeof makeSurface> } {
  const N = trim.length / 4;
  const { xy, width, height } = packShelves(trim, Math.max(MAX_ATLAS_WIDTH, cw));
  const frames = new Int32Array(N * FRAME);
  for (let i = 0; i < N; i++)
    frames.set([xy[i * 2] ?? 0, xy[i * 2 + 1] ?? 0, ...trim.subarray(i * 4, i * 4 + 4)], i * FRAME);
  return { frames, out: makeSurface(width, height) };
}

/** Calls copy for every drawn frame with its box in the grid atlas (gx, gy, w, h) and in the packed one. */
function eachFrame(
  frames: Int32Array,
  cols: number,
  cw: number,
  ch: number,
  copy: (gx: number, gy: number, w: number, h: number, px: number, py: number) => void,
): void {
  for (let i = 0, o = 0; o < frames.length; i++, o += FRAME) {
    const [px = 0, py = 0, tx = 0, ty = 0, w = 0, h = 0] = frames.subarray(o, o + FRAME);
    if (w > 0 && h > 0) copy((i % cols) * cw + tx, Math.floor(i / cols) * ch + ty, w, h, px, py);
  }
}

/** Atlas widths tried when packing, in steps of this many pixels. */
const PACK_WIDTH_STEP = 32;

/**
 * Shelf packing: boxes sorted by height, laid left to right in rows, with FRAME_GAP clear pixels between
 * them. Rows of every width from the widest box up to maxWidth (in PACK_WIDTH_STEP) are tried and the
 * smallest area kept: a fixed width leaves a half-empty last row. Empty boxes (w or h 0) take no room. Pure.
 * @param boxes x, y, w, h per box (only w and h are used)
 * @returns x, y per box, and the size of the packed area
 */
export function packShelves(
  boxes: ArrayLike<number>,
  maxWidth: number,
): { xy: Int32Array; width: number; height: number } {
  const n = Math.floor(boxes.length / 4);
  const w = (i: number): number => boxes[i * 4 + 2] ?? 0;
  const h = (i: number): number => boxes[i * 4 + 3] ?? 0;
  const order: number[] = [];
  let widest = 0;
  for (let i = 0; i < n; i++)
    if (w(i) > 0 && h(i) > 0) {
      order.push(i);
      widest = Math.max(widest, w(i));
    }
  order.sort((a, b) => h(b) - h(a) || w(b) - w(a) || a - b);
  const rows = (limit: number, xy: Int32Array | null): { width: number; height: number } => {
    let x = 0;
    let y = 0;
    let shelf = 0;
    let width = 0;
    for (const i of order) {
      if (x > 0 && x + w(i) > limit) {
        y += shelf + FRAME_GAP;
        x = 0;
        shelf = 0;
      }
      if (xy) {
        xy[i * 2] = x;
        xy[i * 2 + 1] = y;
      }
      x += w(i);
      width = Math.max(width, x);
      x += FRAME_GAP;
      shelf = Math.max(shelf, h(i));
    }
    return { width, height: y + shelf };
  };
  let best = Math.max(widest, maxWidth);
  let bestArea = Infinity;
  for (let limit = widest; limit < maxWidth + PACK_WIDTH_STEP; limit += PACK_WIDTH_STEP) {
    const at = Math.min(limit, Math.max(widest, maxWidth));
    const { width, height } = rows(at, null);
    if (width * height < bestArea) {
      bestArea = width * height;
      best = at;
    }
  }
  const xy = new Int32Array(n * 2);
  return { xy, ...rows(best, xy) };
}

/**
 * The smallest box around the drawn pixels of every cell of an atlas, as x, y, w, h per cell. Pure.
 * @param solid one byte per atlas pixel, non-zero where something is drawn
 */
export function trimCells(
  solid: Uint8Array,
  W: number,
  count: number,
  cols: number,
  cw: number,
  ch: number,
): Int16Array {
  const out = new Int16Array(count * 4);
  for (let i = 0; i < count; i++) {
    const ox = (i % cols) * cw;
    const oy = Math.floor(i / cols) * ch;
    let x0 = cw;
    let y0 = ch;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < ch; y++) {
      const row = (oy + y) * W + ox;
      for (let x = 0; x < cw; x++) {
        if (!solid[row + x]) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
    if (x1 >= 0) {
      out[i * 4] = x0;
      out[i * 4 + 1] = y0;
      out[i * 4 + 2] = x1 - x0 + 1;
      out[i * 4 + 3] = y1 - y0 + 1;
    }
  }
  return out;
}
