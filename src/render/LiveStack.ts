import type { VoxelModel } from '@/voxel/VoxelModel';
import { makeSurface, type Surface } from './canvas';
import { OUTLINE_CSS, SHADOW_DX, SHADOW_DY, SQUASH } from './projection';

/**
 * A separate small model stacked in with the main one, slice for slice: a wheel that steers and turns, a wing
 * flap that opens. Its slices go in right after the main model's slice of the same level.
 */
export interface StackPart {
  model: VoxelModel;
  /** where the centre of the part's slices sits, from the centre of the main model's slices, pixels along and across */
  du: number;
  dv: number;
  /** the main model's slice the part's first slice sits on */
  z0: number;
  /** turn about the part's own centre, radians, the same way as the stack's angle */
  yaw: number;
  /** leans with the body (roll and pitch); unsprung parts such as wheels stay on the road */
  sprung: boolean;
}

export interface StackPose {
  /** parts stacked in with the model; when given, `partsKey` must change whenever any of them changes */
  parts?: readonly StackPart[];
  partsKey?: number;
  /** lean across the model, pixels of shift per slice */
  roll?: number;
  /** lean along the model, pixels of shift per slice */
  pitch?: number;
  /** slice spacing, 1 = normal, less when the suspension is compressed */
  spread?: number;
  outline?: boolean;
  /** draw only a flat shape in this colour */
  silhouette?: string;
}

/**
 * A turn smaller than this moves the rim of a 6 m car by under a fifth of a pixel: the stack of the
 * previous frame is drawn again instead of a new one. Lean changes below LEAN_EPS (a fifth of a pixel over the stack) likewise.
 */
const ANGLE_EPS = 0.004;
const LEAN_EPS = 0.01;

const NO_PARTS: readonly StackPart[] = [];

/** A rectangle on one of the stack's surfaces. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Parts can reach this far outside the main model's box (a steered wheel), pixels. */
const PART_MARGIN = 3;

/**
 * Where a point of a stacked model lands on screen, from the point the stack is drawn at. (u, v) is the point
 * in slice pixels from the centre of the slice (u towards the slice's right = the model's +x, v down = +y),
 * k the slice. The lean shifts slice k by (pitch * k, roll * k) as in the stack. Pure.
 */
export function stackPoint(
  angle: number,
  u: number,
  v: number,
  k: number,
  roll: number,
  pitch: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const U = u + pitch * k;
  const V = v + roll * k;
  out.x = c * U - s * V;
  out.y = (s * U + c * V) * SQUASH - k;
  return out;
}

/** Is the stack drawn last still good for this pose? Pure. */
export function sameStack(
  last: { angle: number; roll: number; pitch: number; spread: number },
  angle: number,
  roll: number,
  pitch: number,
  spread: number,
): boolean {
  let d = Math.abs(angle - last.angle) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return (
    d < ANGLE_EPS &&
    Math.abs(roll - last.roll) < LEAN_EPS &&
    Math.abs(pitch - last.pitch) < LEAN_EPS &&
    spread === last.spread
  );
}

/**
 * Stacks a model slice by slice. Slower than a BakedSprite but the angle is exact and the model can roll
 * and pitch. Used for cars.
 *
 * The finished stack (with its outline) and its shadow are kept: while the model, angle and lean stay the
 * same to within a hair, a frame costs one copy instead of a stack. Give every car its own LiveStack to
 * benefit; a shared one still works but restacks whenever the car changes.
 */
export class LiveStack {
  private readonly cx: number;
  private readonly cy: number;
  private readonly scratch: Surface;
  private readonly mask: Surface;
  /** the stack with its outline around it, ready to copy */
  private readonly framed: Surface;
  private readonly shadow: Surface;
  private readonly shadowX: number;
  private readonly shadowY: number;
  /** the part of the scratch surface the latest stack covers: only that is cleared, masked and copied */
  private readonly box: Box = { x: 0, y: 0, w: 0, h: 0 };
  private readonly shadowBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** the box the framed surface was last drawn for (it covers one pixel more on every side) */
  private readonly framedBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** what the surfaces hold now */
  private last = {
    model: null as VoxelModel | null,
    angle: 0,
    roll: 0,
    pitch: 0,
    spread: 1,
    key: NaN,
  };
  private framedFresh = false;
  private shadowFor: { model: VoxelModel | null; angle: number } = { model: null, angle: 0 };

  /** @param maxRadius the largest model radius this stack will be asked to draw */
  constructor(maxRadius: number, maxSlices: number) {
    const size = 2 * maxRadius + 8;
    this.cx = size / 2;
    this.cy = size - maxRadius - 4 + maxSlices;
    const h = size + maxSlices;
    this.scratch = makeSurface(size, h);
    this.mask = makeSurface(size, h);
    this.framed = makeSurface(size + 2, h + 2);
    this.shadowX = maxRadius + 2;
    this.shadowY = Math.ceil(maxRadius * SQUASH) + 2;
    this.shadow = makeSurface(
      size + Math.ceil(maxSlices * SHADOW_DX) + 2,
      Math.ceil(2 * maxRadius * SQUASH) + Math.ceil(maxSlices * SHADOW_DY) + 6,
    );
  }

  draw(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    sx: number,
    sy: number,
    angle: number,
    pose: StackPose = {},
  ): void {
    this.restack(m, angle, pose.roll ?? 0, pose.pitch ?? 0, pose.spread ?? 1, pose);
    const X = Math.round(sx - this.cx);
    const Y = Math.round(sy - this.cy);
    const b = this.box;
    if (pose.silhouette !== undefined) {
      this.fillMask(pose.silhouette);
      ctx.drawImage(this.mask.canvas, b.x, b.y, b.w, b.h, X + b.x, Y + b.y, b.w, b.h);
      this.framedFresh = false;
      return;
    }
    if (pose.outline === false) {
      ctx.drawImage(this.scratch.canvas, b.x, b.y, b.w, b.h, X + b.x, Y + b.y, b.w, b.h);
      return;
    }
    if (!this.framedFresh) this.frame();
    // the framed copy is one pixel bigger on every side
    ctx.drawImage(
      this.framed.canvas,
      b.x,
      b.y,
      b.w + 2,
      b.h + 2,
      X + b.x - 1,
      Y + b.y - 1,
      b.w + 2,
      b.h + 2,
    );
  }

  /** Shadow drawn straight into the shadow layer. `lift` is the height above ground in pixels. */
  drawShadow(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    sx: number,
    sy: number,
    angle: number,
    lift = 0,
  ): void {
    if (lift !== 0) {
      this.shadowLive(ctx, m, sx, sy, angle, lift);
      return;
    }
    const f = this.shadowFor;
    if (
      f.model !== m ||
      !sameStack({ angle: f.angle, roll: 0, pitch: 0, spread: 1 }, angle, 0, 0, 1)
    ) {
      this.bakeShadow(m, angle);
      f.model = m;
      f.angle = angle;
    }
    const b = this.shadowBox;
    const X = Math.round(sx) - this.shadowX;
    const Y = Math.round(sy) - this.shadowY;
    ctx.drawImage(this.shadow.canvas, b.x, b.y, b.w, b.h, X + b.x, Y + b.y, b.w, b.h);
  }

  private restack(
    m: VoxelModel,
    angle: number,
    roll: number,
    pitch: number,
    spread: number,
    pose: StackPose,
  ): void {
    const last = this.last;
    const parts = pose.parts ?? NO_PARTS;
    const key = parts.length === 0 ? 0 : (pose.partsKey ?? NaN);
    if (last.model === m && last.key === key && sameStack(last, angle, roll, pitch, spread)) return;
    this.last = { model: m, angle, roll, pitch, spread, key };
    this.framedFresh = false;
    const { sw, sh, n, strip } = m;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const g = this.scratch.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    // clear what the previous stack left, then work only inside this one's box: a car takes a fraction of
    // the square that any angle needs
    const b = this.box;
    if (b.w > 0) g.clearRect(b.x, b.y, b.w, b.h);
    this.fitBox(sw, sh, n, c, s, roll, pitch, spread, parts.length > 0 ? PART_MARGIN : 0);
    let top = n;
    for (const p of parts) top = Math.max(top, p.z0 + p.model.n);
    for (let k = 0; k < top; k++) {
      // roll shifts the upper slices across the car, pitch shifts them along it
      const lx = pitch * k;
      const ly = roll * k;
      const y = this.cy - k * spread;
      if (k < n) {
        g.setTransform(
          c,
          s * SQUASH,
          -s,
          c * SQUASH,
          this.cx + lx * c - ly * s,
          y + (lx * s + ly * c) * SQUASH,
        );
        g.drawImage(strip, m.sliceX(k), m.sliceY(k), sw, sh, -sw / 2, -sh / 2, sw, sh);
      }
      for (const p of parts) {
        const j = k - p.z0;
        const pm = p.model;
        if (j < 0 || j >= pm.n) continue;
        const u = p.du + (p.sprung ? lx : 0);
        const v = p.dv + (p.sprung ? ly : 0);
        const pc = p.yaw === 0 ? c : Math.cos(angle + p.yaw);
        const ps = p.yaw === 0 ? s : Math.sin(angle + p.yaw);
        g.setTransform(
          pc,
          ps * SQUASH,
          -ps,
          pc * SQUASH,
          this.cx + u * c - v * s,
          y + (u * s + v * c) * SQUASH,
        );
        g.drawImage(
          pm.strip,
          pm.sliceX(j),
          pm.sliceY(j),
          pm.sw,
          pm.sh,
          -pm.sw / 2,
          -pm.sh / 2,
          pm.sw,
          pm.sh,
        );
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Put the dark outline (four shifted copies of the silhouette) and the stack on the framed surface. */
  private frame(): void {
    this.fillMask(OUTLINE_CSS);
    const f = this.framed.ctx;
    const b = this.box;
    const old = this.framedBox;
    if (old.w > 0) f.clearRect(old.x, old.y, old.w + 2, old.h + 2);
    old.x = b.x;
    old.y = b.y;
    old.w = b.w;
    old.h = b.h;
    const m = this.mask.canvas;
    // framed pixel (x + 1, y + 1) is scratch pixel (x, y)
    f.drawImage(m, b.x, b.y, b.w, b.h, b.x, b.y + 1, b.w, b.h);
    f.drawImage(m, b.x, b.y, b.w, b.h, b.x + 2, b.y + 1, b.w, b.h);
    f.drawImage(m, b.x, b.y, b.w, b.h, b.x + 1, b.y, b.w, b.h);
    f.drawImage(m, b.x, b.y, b.w, b.h, b.x + 1, b.y + 2, b.w, b.h);
    f.drawImage(this.scratch.canvas, b.x, b.y, b.w, b.h, b.x + 1, b.y + 1, b.w, b.h);
    this.framedFresh = true;
  }

  /** The box on the scratch surface that a stack of these slices, turned and leaning, can touch. */
  private fitBox(
    sw: number,
    sh: number,
    n: number,
    c: number,
    s: number,
    roll: number,
    pitch: number,
    spread: number,
    margin: number,
  ): void {
    const ac = Math.abs(c);
    const as = Math.abs(s);
    // corners of a turned slice: half extents across and (squashed) down the screen, plus a pixel each way
    const ex = (ac * sw + as * sh) / 2 + 2 + margin;
    const ey = ((as * sw + ac * sh) / 2) * SQUASH + 2 + margin;
    const lean = (Math.abs(roll) + Math.abs(pitch)) * n;
    const W = this.scratch.canvas.width;
    const H = this.scratch.canvas.height;
    const x0 = Math.max(0, Math.floor(this.cx - ex - lean));
    const x1 = Math.min(W, Math.ceil(this.cx + ex + lean));
    const y0 = Math.max(0, Math.floor(this.cy - ey - lean - Math.max(0, n - 1) * spread));
    const y1 = Math.min(H, Math.ceil(this.cy + ey + lean));
    const b = this.box;
    b.x = x0;
    b.y = y0;
    b.w = Math.max(1, x1 - x0);
    b.h = Math.max(1, y1 - y0);
  }

  private bakeShadow(m: VoxelModel, angle: number): void {
    const g = this.shadow.ctx;
    const b = this.shadowBox;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (b.w > 0) g.clearRect(b.x, b.y, b.w, b.h);
    this.paintShadow(g, m, this.shadowX, this.shadowY, angle, 0);
    const c = Math.abs(Math.cos(angle));
    const s = Math.abs(Math.sin(angle));
    const ex = (c * m.sw + s * m.sh) / 2 + 2;
    const ey = ((s * m.sw + c * m.sh) / 2) * SQUASH + 2;
    const W = this.shadow.canvas.width;
    const H = this.shadow.canvas.height;
    b.x = Math.max(0, Math.floor(this.shadowX - ex));
    b.y = Math.max(0, Math.floor(this.shadowY - ey));
    b.w = Math.min(W, Math.ceil(this.shadowX + ex + m.n * SHADOW_DX + 1)) - b.x;
    b.h = Math.min(H, Math.ceil(this.shadowY + ey + m.n * SHADOW_DY + 1)) - b.y;
  }

  private shadowLive(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    sx: number,
    sy: number,
    angle: number,
    lift: number,
  ): void {
    this.paintShadow(ctx, m, Math.round(sx), Math.round(sy), angle, lift);
  }

  /** The black slices pushed sideways as they rise, on flat ground at (x, y). */
  private paintShadow(
    ctx: CanvasRenderingContext2D,
    m: VoxelModel,
    x: number,
    y: number,
    angle: number,
    lift: number,
  ): void {
    const { sw, sh, n, silhouette } = m;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let k = 0; k < n; k += 2) {
      ctx.setTransform(
        c,
        s * SQUASH,
        -s,
        c * SQUASH,
        x + Math.round((k + lift) * SHADOW_DX),
        y + Math.round((k + lift) * SHADOW_DY),
      );
      ctx.drawImage(silhouette, m.sliceX(k), m.sliceY(k), sw, sh, -sw / 2, -sh / 2, sw, sh);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private fillMask(colour: string): void {
    const m = this.mask.ctx;
    const b = this.box;
    // 'copy' and 'source-in' would touch every pixel of the surface; clearing the box and painting
    // 'source-atop' only touches the box
    m.clearRect(b.x, b.y, b.w, b.h);
    m.drawImage(this.scratch.canvas, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
    m.globalCompositeOperation = 'source-atop';
    m.fillStyle = colour;
    m.fillRect(b.x, b.y, b.w, b.h);
    m.globalCompositeOperation = 'source-over';
  }
}
