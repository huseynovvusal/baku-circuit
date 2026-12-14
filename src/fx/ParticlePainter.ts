import { css, shade, type Rgb } from '@/core/color';
import { PX_PER_M } from '@/core/units';
import { makeSurface } from '@/render/canvas';
import type { FollowCamera } from '@/render/FollowCamera';
import { FLAME, FLAME_BLUE, SPARK_HEAT } from './palette';
import { ParticleKind } from './ParticleKind';
import type { ParticleSystem } from './ParticleSystem';

/** `ground`: chips lying on the road. `air`: everything that flies or floats. */
export type ParticleLayer = 'ground' | 'air' | 'all';

const MAX_PUFF_RADIUS = 22;
/** Opacity of a puff at its thickest, just after it is born. */
const PUFF_ALPHA = 0.7;
/** Share of its life over which a new puff fades in, so it does not pop up. */
const PUFF_FADE_IN = 0.08;
/** Puff opacity is drawn in steps this fine: smooth to the eye, and few enough to keep the canvas state calm. */
const PUFF_ALPHA_STEPS = 24;
/** Density rings of a puff, centre to rim: the edge fades out over these instead of ending in an outline. */
const PUFF_RINGS = [1, 0.88, 0.7, 0.48, 0.24] as const;
const SPARK_CSS = SPARK_HEAT.map((c) => css(c));
const SHADOW_CSS = 'rgb(0,0,0)';
/** a chip blinks out over its last seconds */
const CHIP_FADE = 1.2;
const CULL = 28;

/**
 * Draws the pool with whole pixels only: squares for sparks and chips, soft-edged pixel discs for smoke.
 * Smoke fades in fine opacity steps and its discs thin out towards the rim, never by blurring.
 */
export class ParticlePainter {
  private readonly puffs = new Map<number, HTMLCanvasElement>();
  private readonly colours = new Map<Rgb, string>();
  private readonly shades = new Map<Rgb, string>();

  draw(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    p: ParticleSystem,
    layer: ParticleLayer,
  ): void {
    const W = ctx.canvas.width;
    const H = ctx.canvas.height;
    if (layer !== 'air') this.chips(ctx, cam, p, W, H, true);
    if (layer !== 'ground') {
      this.chips(ctx, cam, p, W, H, false);
      this.smoke(ctx, cam, p, W, H);
      this.flames(ctx, cam, p, W, H);
      this.sparks(ctx, cam, p, W, H);
    }
    ctx.globalAlpha = 1;
  }

  /** Chips and dust. `lying` picks the ones at rest on the road, otherwise the ones still moving. */
  private chips(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    p: ParticleSystem,
    W: number,
    H: number,
    lying: boolean,
  ): void {
    for (let i = 0; i < p.count; i++) {
      const kind = p.kind[i] as ParticleKind;
      if (kind !== ParticleKind.Chip && kind !== ParticleKind.Dust) continue;
      if ((p.resting[i] === 1) !== lying) continue;
      const wx = p.x[i] ?? 0;
      const wy = p.y[i] ?? 0;
      const gx = Math.floor(cam.screenX(wx, wy));
      const gy = Math.floor(cam.screenY(wx, wy));
      const lift = Math.round((p.z[i] ?? 0) * PX_PER_M);
      if (gx < -CULL || gx > W + CULL || gy < -CULL || gy - lift > H + CULL) continue;
      const life = p.life[i] ?? 0;
      const colour = p.colour[i] ?? 0;
      if (kind === ParticleKind.Dust) {
        ctx.globalAlpha = life / (p.maxLife[i] ?? 1) > 0.35 ? 0.85 : 0.45;
        ctx.fillStyle = this.cssOf(colour);
        ctx.fillRect(gx, gy - lift, 1, 1);
        continue;
      }
      const s = Math.max(1, Math.round((p.size[i] ?? 0) * PX_PER_M));
      // a flying piece shows its long and its short side in turn
      const flip = !lying && ((Math.floor(life * 13) + (p.variant[i] ?? 0)) & 1) === 1;
      const w = flip && s > 1 ? s - 1 : s;
      const h = !flip && s > 1 ? s - 1 : s;
      if (lift > 1) {
        ctx.globalAlpha = 0.3;
        ctx.fillStyle = SHADOW_CSS;
        ctx.fillRect(gx + 1, gy, w, 1);
      }
      ctx.globalAlpha = life > CHIP_FADE ? 1 : life > CHIP_FADE / 2 ? 0.66 : 0.33;
      ctx.fillStyle = this.cssOf(colour);
      ctx.fillRect(gx, gy - lift - h + 1, w, h);
      if (h > 1) {
        ctx.fillStyle = this.shadeOf(colour);
        ctx.fillRect(gx, gy - lift, w, 1);
      }
    }
  }

  private smoke(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    p: ParticleSystem,
    W: number,
    H: number,
  ): void {
    for (let i = 0; i < p.count; i++) {
      if (p.kind[i] !== ParticleKind.Smoke) continue;
      const wx = p.x[i] ?? 0;
      const wy = p.y[i] ?? 0;
      const r = Math.max(1, Math.min(MAX_PUFF_RADIUS, Math.round((p.size[i] ?? 0) * PX_PER_M)));
      const sx = Math.floor(cam.screenX(wx, wy));
      const sy = Math.floor(cam.screenY(wx, wy) - (p.z[i] ?? 0) * PX_PER_M);
      if (sx < -r || sx > W + r || sy < -r || sy > H + r) continue;
      const t = (p.life[i] ?? 0) / (p.maxLife[i] ?? 1);
      const alpha = puffAlpha(t);
      if (alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.puff(p.colour[i] ?? 0, r, (p.variant[i] ?? 0) & 3), sx - r, sy - r);
    }
  }

  private sparks(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    p: ParticleSystem,
    W: number,
    H: number,
  ): void {
    ctx.globalAlpha = 1;
    const last = SPARK_CSS.length - 1;
    for (let i = 0; i < p.count; i++) {
      if (p.kind[i] !== ParticleKind.Spark) continue;
      const wx = p.x[i] ?? 0;
      const wy = p.y[i] ?? 0;
      const sx = cam.screenX(wx, wy);
      const sy = cam.screenY(wx, wy) - (p.z[i] ?? 0) * PX_PER_M;
      if (sx < -CULL || sx > W + CULL || sy < -CULL || sy > H + CULL) continue;
      const age = 1 - (p.life[i] ?? 0) / (p.maxLife[i] ?? 1);
      const heat = Math.min(last, Math.floor(age * age * (last + 1)));
      // the streak points back along the way the spark came, as seen on screen
      const bx = wx - (p.vx[i] ?? 0);
      const by = wy - (p.vy[i] ?? 0);
      const dx = cam.screenX(bx, by) - sx;
      const dy = cam.screenY(bx, by) + (p.vz[i] ?? 0) * PX_PER_M - sy - (p.z[i] ?? 0) * PX_PER_M;
      const len = Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
      const hx = Math.floor(sx);
      const hy = Math.floor(sy);
      ctx.fillStyle = SPARK_CSS[Math.min(last, heat + 1)] ?? '';
      ctx.fillRect(hx + Math.round(dx / len), hy + Math.round(dy / len), 1, 1);
      if (len > 14 * PX_PER_M)
        ctx.fillRect(hx + Math.round((2 * dx) / len), hy + Math.round((2 * dy) / len), 1, 1);
      ctx.fillStyle = SPARK_CSS[heat] ?? '';
      ctx.fillRect(hx, hy, 1, 1);
    }
  }

  /** Exhaust flames as hard bright pixels that cool and shrink. */
  private flames(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    p: ParticleSystem,
    W: number,
    H: number,
  ): void {
    const last = FLAME.length - 1;
    for (let i = 0; i < p.count; i++) {
      if (p.kind[i] !== ParticleKind.Flame) continue;
      const wx = p.x[i] ?? 0;
      const wy = p.y[i] ?? 0;
      const sx = Math.floor(cam.screenX(wx, wy));
      const sy = Math.floor(cam.screenY(wx, wy) - (p.z[i] ?? 0) * PX_PER_M);
      if (sx < -CULL || sx > W + CULL || sy < -CULL || sy > H + CULL) continue;
      const life = p.life[i] ?? 0;
      const variant = p.variant[i] ?? 0;
      const age = 1 - life / (p.maxLife[i] ?? 1);
      const step = Math.min(last, Math.floor(age * (last + 1)));
      const colours = (variant & 1) === 1 ? FLAME_BLUE : FLAME;
      const s = Math.max(1, Math.round((p.size[i] ?? 0) * PX_PER_M * (1 - 0.5 * age)));
      ctx.globalAlpha = age > 0.75 ? 0.6 : 1;
      ctx.fillStyle = colours[step] ?? '';
      ctx.fillRect(sx, sy - s + 1, s, s);
    }
    ctx.globalAlpha = 1;
  }

  private cssOf(colour: Rgb): string {
    let s = this.colours.get(colour);
    if (s === undefined) {
      s = css(colour);
      this.colours.set(colour, s);
    }
    return s;
  }

  private shadeOf(colour: Rgb): string {
    let s = this.shades.get(colour);
    if (s === undefined) {
      s = css(shade(colour, 0.62));
      this.shades.set(colour, s);
    }
    return s;
  }

  /**
   * A soft pixel disc of one colour: dense in the middle, fading out through a few rings to nothing at the
   * rim, with a slightly lumpy edge picked by `phase`. Built once per look and kept.
   */
  private puff(colour: Rgb, r: number, phase: number): HTMLCanvasElement {
    const key = (colour * 32 + r) * 4 + phase;
    let sprite = this.puffs.get(key);
    if (sprite) return sprite;
    const d = 2 * r + 1;
    const surface = makeSurface(d, d);
    const g = surface.ctx;
    const lit = css(colour);
    const shaded = css(shade(colour, 0.84));
    const rings = PUFF_RINGS.length;
    for (let y = 0; y < d; y++)
      for (let x = 0; x < d; x++) {
        const dx = x - r;
        const dy = y - r;
        // a little wobble on the distance so the rings are not perfect circles
        const lump = 0.08 * Math.sin(Math.atan2(dy, dx) * 3 + phase * 1.7);
        const q = Math.sqrt(dx * dx + dy * dy) / (r + 0.5) + lump;
        if (q >= 1) continue;
        const ring = Math.min(rings - 1, Math.floor(q * q * rings));
        g.globalAlpha = PUFF_RINGS[ring] ?? 0;
        // lit from the upper left like everything else: the lower right of a puff is in its own shade
        g.fillStyle = dx * 0.5 + dy > r * 0.4 ? shaded : lit;
        g.fillRect(x, y, 1, 1);
      }
    sprite = surface.canvas;
    this.puffs.set(key, sprite);
    return sprite;
  }
}

/**
 * Opacity of a puff with `t` of its life left (1 new .. 0 gone): a quick fade in, then a smooth fade out to
 * nothing, in fine steps. Pure.
 */
export function puffAlpha(t: number): number {
  const age = 1 - t;
  const a = PUFF_ALPHA * Math.min(1, age / PUFF_FADE_IN) * Math.pow(Math.max(0, t), 0.75);
  return Math.round(a * PUFF_ALPHA_STEPS) / PUFF_ALPHA_STEPS;
}
