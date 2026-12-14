import { TAU } from '@/core/math';
import type { VoxelModel } from '@/voxel/VoxelModel';
import { makeSurface } from './canvas';
import { OUTLINE_RGB, SHADOW_DX, SHADOW_DY, SQUASH } from './projection';

interface Atlas {
  readonly canvas: HTMLCanvasElement;
  /** cell size and the anchor (the model's ground centre) inside a cell */
  readonly cw: number;
  readonly ch: number;
  readonly ax: number;
  readonly ay: number;
  readonly cols: number;
  /**
   * Per angle, the part of its cell that holds pixels: x, y, w, h. Drawing only that skips the empty corners
   * of a turned model, which are most of a long one's cell. Null: draw the whole cell.
   */
  readonly trim: Int16Array | null;
}

const MAX_ATLAS_WIDTH = 2048;
/**
 * Turning the view by one baked angle moves the rim of a sprite by its radius times the step. Big scenery
 * gets more angles, so that jump stays near this many game pixels (Dustline Rally's small props jump
 * about 3 to 4)...
 */
const TARGET_STEP_PX = 4;
/** ...as long as the atlas stays under this many pixels (4 bytes each); 128 angles at most. */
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
    const t = a.trim;
    const x = t ? (t[i * 4] ?? 0) : 0;
    const y = t ? (t[i * 4 + 1] ?? 0) : 0;
    const w = t ? (t[i * 4 + 2] ?? 0) : a.cw;
    const h = t ? (t[i * 4 + 3] ?? 0) : a.ch;
    if (w <= 0 || h <= 0) return;
    const k = this.scale;
    ctx.drawImage(
      a.canvas,
      (i % a.cols) * a.cw + x,
      Math.floor(i / a.cols) * a.ch + y,
      w,
      h,
      Math.round(sx) + (x - a.ax) * k,
      Math.round(sy) + (y - a.ay) * k,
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
    const solid = this.hardenAndOutline(ctx, canvas.width, canvas.height);
    const trim = trimCells(solid, canvas.width, N, cols, cw, ch);
    return { canvas, cw, ch, ax, ay, cols, trim };
  }

  /**
   * Make every pixel fully opaque or fully clear, then draw a dark line around the finished stack.
   * @returns per pixel, 1 where anything is drawn (body or outline)
   */
  private hardenAndOutline(ctx: CanvasRenderingContext2D, W: number, H: number): Uint8Array {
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
    ctx.putImageData(img, 0, 0);
    for (let i = 0, p = 3; i < W * H; i++, p += 4) solid[i] = (d[p] ?? 0) > 0 ? 1 : 0;
    return solid;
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
    return { canvas, cw, ch, ax, ay, cols, trim: null };
  }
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
