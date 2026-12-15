import { OUTLINE_CSS, OUTLINE_RGB, SHADOW_DX, SHADOW_DY } from '../projection';
import { FacadePainter } from './FacadePainter';
import { SHADE_LEVELS } from './geometry';
import { PixelLine } from './PixelLine';
import type { LocalMatrix, Prism } from './Prism';
import { ROOF_TEXELS_PER_M, RoofPainter } from './RoofPainter';

/** What is laid over a wall for each brightness step: a little white on the lit side, black on the others. */
const SHADE_STYLE: readonly (string | null)[] = [
  'rgba(255,244,214,0.16)',
  null,
  'rgba(30,24,52,0.12)',
  'rgba(30,24,52,0.24)',
  'rgba(30,24,52,0.36)',
];
if (SHADE_STYLE.length !== SHADE_LEVELS) throw new Error('one shade style per level');

/** Roof pixels painted in one step for each facade column a step may paint (about as much work). */
const ROOF_PIXELS_PER_TEXEL = 64;

/** Most walls one outline has. */
const MAX_WALLS = 256;

/**
 * Draws the pieces of a prism: textured walls sheared along their base line, the roof turned and squashed
 * like the ground, and one pixel lines on the edges. It also paints the textures when they are first needed.
 * Every method leaves its own transform on the context; callers reset it when they are done.
 */
export class PrismPainter {
  private readonly facades = new FacadePainter();
  private readonly roofs = new RoofPainter();
  /** silhouette edges */
  private readonly outline = new PixelLine(OUTLINE_CSS, 2);
  /** edges inside the shape: between two lit walls, between a wall and its roof */
  private readonly crease = new PixelLine(
    `rgba(${String(OUTLINE_RGB[0])},${String(OUTLINE_RGB[1])},${String(OUTLINE_RGB[2])},0.45)`,
  );
  private readonly order = new Int16Array(MAX_WALLS);
  private readonly key = new Float32Array(MAX_WALLS);

  /** Paint the textures of a prism if it has none. Returns the bytes they take. */
  bake(p: Prism): number {
    let bytes = 0;
    if (!p.strip) {
      const job = p.stripJob;
      if (job) {
        job.step(Infinity);
        p.strip = job.strip;
        p.stripJob = null;
      } else {
        p.strip = this.facades.paint(p.lengthsTx, p.wallUnits, p.skin.facade, p.seed, p.q);
        bytes += p.strip.bytes;
      }
    }
    if (!p.roof) {
      const job = p.roofJob;
      if (job) {
        job.step(Infinity);
        p.roof = job.texture;
        p.roofJob = null;
      } else {
        p.roof = this.roofs.paint(p.ring, p.skin.roof, p.seed);
        bytes += p.roof.bytes;
      }
    }
    return bytes;
  }

  /**
   * Paint a part of the missing textures of a prism: about `texels` columns of facade, or a part of the roof
   * once the facade is done. Returns the bytes of the images it made (counted when an image is made).
   */
  bakeStep(p: Prism, texels: number): number {
    let bytes = 0;
    if (!p.strip) {
      let job = p.stripJob;
      if (!job) {
        job = this.facades.begin(p.lengthsTx, p.wallUnits, p.skin.facade, p.seed, p.q);
        p.stripJob = job;
        bytes += job.strip.bytes;
      }
      job.step(texels);
      if (job.done) {
        p.strip = job.strip;
        p.stripJob = null;
      }
      return bytes;
    }
    if (!p.roof) {
      let job = p.roofJob;
      if (!job) {
        job = this.roofs.begin(p.ring, p.skin.roof, p.seed);
        p.roofJob = job;
        bytes += job.bytes;
      }
      if (job.step(texels * ROOF_PIXELS_PER_TEXEL)) {
        p.roof = job.texture;
        p.roofJob = null;
      }
    }
    return bytes;
  }

  /** The stretch t0..t1 of one wall: texture, shading, and the lines at its foot and corners. */
  wall(ctx: CanvasRenderingContext2D, p: Prism, edge: number, t0: number, t1: number): void {
    const strip = p.strip;
    if (!strip) return;
    const n = p.n;
    const next = edge + 1 === n ? 0 : edge + 1;
    const prev = edge === 0 ? n - 1 : edge - 1;
    const x0 = p.sx[edge] ?? 0;
    const y0 = p.sy[edge] ?? 0;
    const dx = (p.sx[next] ?? 0) - x0;
    const dy = (p.sy[next] ?? 0) - y0;
    const len = p.lengthsTx[edge] ?? 1;
    const kx = dx / len;
    if (kx <= 0) return;
    // one screen pixel more where the wall goes on, so two stretches never leave a seam between them
    const more = Math.min(4, 1 / kx);
    const startsAtCorner = t0 <= 0 && (p.corner[edge] === 1 || p.facing[prev] === 0);
    const endsAtCorner = t1 >= 1 && (p.corner[next] === 1 || p.facing[next] === 0);
    const u0 = startsAtCorner ? 0 : Math.max(-1, t0 * len - more);
    const u1 = endsAtCorner ? len : Math.min(len + 1, t1 * len + more);
    ctx.setTransform(kx, dy / len, 0, p.texel, x0, y0 - p.topPx);
    strip.drawWall(ctx, edge, u0, u1);
    const style = SHADE_STYLE[p.shade[edge] ?? 1];
    if (style) {
      ctx.fillStyle = style;
      ctx.fillRect(u0, 0, u1 - u0, strip.wallTx);
    }
    const xa = x0 + dx * Math.max(0, t0);
    const ya = y0 + dy * Math.max(0, t0) - p.basePx;
    const xb = x0 + dx * Math.min(1, t1);
    const yb = y0 + dy * Math.min(1, t1) - p.basePx;
    this.outline.draw(ctx, xa, ya, xb, yb);
    if (t0 <= 0 && startsAtCorner)
      (p.facing[prev] === 0 ? this.outline : this.crease).vertical(
        ctx,
        Math.round(xa),
        ya - p.wallPx,
        ya,
      );
    if (t1 >= 1 && endsAtCorner)
      (p.facing[next] === 0 ? this.outline : this.crease).vertical(
        ctx,
        Math.round(xb),
        yb - p.wallPx,
        yb,
      );
  }

  /** The line along the top of a wall: the edge of the roof. */
  topLine(ctx: CanvasRenderingContext2D, p: Prism, edge: number, t0: number, t1: number): void {
    const next = edge + 1 === p.n ? 0 : edge + 1;
    const x0 = p.sx[edge] ?? 0;
    const y0 = (p.sy[edge] ?? 0) - p.topPx;
    const dx = (p.sx[next] ?? 0) - x0;
    const dy = (p.sy[next] ?? 0) - (p.sy[edge] ?? 0);
    const line = p.facing[edge] === 1 ? this.crease : this.outline;
    line.draw(ctx, x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1);
  }

  /** The line where a wall stands on the ground, whether the wall can be seen or not. */
  footLine(ctx: CanvasRenderingContext2D, p: Prism, edge: number): void {
    const next = edge + 1 === p.n ? 0 : edge + 1;
    this.outline.draw(
      ctx,
      p.sx[edge] ?? 0,
      (p.sy[edge] ?? 0) - p.basePx,
      p.sx[next] ?? 0,
      (p.sy[next] ?? 0) - p.basePx,
    );
  }

  /**
   * A rectangle of the roof image, given in texels. The whole roof is (0, 0, width, height).
   * @param m the matrix of the building the prism belongs to
   */
  roof(
    ctx: CanvasRenderingContext2D,
    m: LocalMatrix,
    p: Prism,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const roof = p.roof;
    if (!roof || w <= 0 || h <= 0) return;
    const k = 1 / ROOF_TEXELS_PER_M;
    ctx.setTransform(m.m11 * k, m.m12 * k, m.m21 * k, m.m22 * k, m.tx, m.ty - p.topPx);
    ctx.drawImage(roof.canvas, x, y, w, h, roof.x0 + x, roof.y0 + y, w, h);
  }

  /** A whole prism at once: the walls that can be seen from far to near, the roof, the roof edge. */
  whole(ctx: CanvasRenderingContext2D, m: LocalMatrix, p: Prism): void {
    const count = this.sortFacing(p);
    for (let k = 0; k < count; k++) this.wall(ctx, p, this.order[k] ?? 0, 0, 1);
    const roof = p.roof;
    if (roof) this.roof(ctx, m, p, 0, 0, roof.canvas.width, roof.canvas.height);
    for (let i = 0; i < p.n; i++) this.topLine(ctx, p, i, 0, 1);
  }

  /** Add the outline of the shadow a prism throws on flat ground to the current path. */
  shadowPath(ctx: CanvasRenderingContext2D, p: Prism): void {
    const { sx, sy, n } = p;
    const ax = p.basePx * SHADOW_DX;
    const ay = p.basePx * SHADOW_DY;
    const bx = p.topPx * SHADOW_DX;
    const by = p.topPx * SHADOW_DY;
    for (let pass = 0; pass < 2; pass++) {
      const ox = pass === 0 ? ax : bx;
      const oy = pass === 0 ? ay : by;
      ctx.moveTo((sx[0] ?? 0) + ox, (sy[0] ?? 0) + oy);
      for (let i = 1; i < n; i++) ctx.lineTo((sx[i] ?? 0) + ox, (sy[i] ?? 0) + oy);
      ctx.closePath();
    }
    // what each wall sweeps on the way from the bottom shadow to the top one, wound like the outline so
    // that the non-zero fill joins the pieces instead of cutting holes
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const x0 = sx[i] ?? 0;
      const y0 = sy[i] ?? 0;
      const x1 = sx[j] ?? 0;
      const y1 = sy[j] ?? 0;
      const cross = (x1 - x0) * (by - ay) - (y1 - y0) * (bx - ax);
      if (cross < 0) {
        ctx.moveTo(x0 + ax, y0 + ay);
        ctx.lineTo(x1 + ax, y1 + ay);
        ctx.lineTo(x1 + bx, y1 + by);
        ctx.lineTo(x0 + bx, y0 + by);
      } else {
        ctx.moveTo(x0 + ax, y0 + ay);
        ctx.lineTo(x0 + bx, y0 + by);
        ctx.lineTo(x1 + bx, y1 + by);
        ctx.lineTo(x1 + ax, y1 + ay);
      }
      ctx.closePath();
    }
  }

  /** Put the walls that face the viewer into `order`, farthest first. Returns how many there are. */
  private sortFacing(p: Prism): number {
    const { order, key } = this;
    let count = 0;
    for (let i = 0; i < p.n && count < MAX_WALLS; i++) {
      if (p.facing[i] === 0) continue;
      const j = i + 1 === p.n ? 0 : i + 1;
      const depth = Math.min(p.sy[i] ?? 0, p.sy[j] ?? 0);
      let k = count++;
      while (k > 0 && (key[k - 1] ?? 0) > depth) {
        key[k] = key[k - 1] ?? 0;
        order[k] = order[k - 1] ?? 0;
        k--;
      }
      key[k] = depth;
      order[k] = i;
    }
    return count;
  }
}
