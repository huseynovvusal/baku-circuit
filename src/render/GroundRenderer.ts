import { COARSE_SCALE, VOX_PER_M } from '@/core/units';
import { Ground, GROUND_KINDS, type GroundPlan, type GroundShape } from '@/world/GroundPlan';
import { makeSurface, type Surface } from './canvas';
import type { FollowCamera } from './FollowCamera';
import { groundColour, type Surround } from './GroundTexture';
import { SQUASH } from './projection';

/** Chunk size in ground units (coarse grid, 16 m). */
const CS = 128;
/** One pixel of overlap on every side hides the seams between rotated chunks. */
const S = CS + 2;

interface Chunk {
  readonly surface: Surface;
  readonly x0: number;
  readonly y0: number;
  lastUsed: number;
}

/** Extra pixels rasterised round a tile, so a pixel near the tile's edge still sees its neighbours. */
const M = 8;
const R = CS + 2 * M;
/** Distances at which water looks for the shore. */
const SHORE_STEPS = [1, 2, 3, 5, 7] as const;

/**
 * Paints the ground as a cache of small textured tiles. A tile is rasterised once from the GroundPlan
 * (which material is where), textured pixel by pixel, and then only drawn with the camera transform.
 * Skid marks are stamped straight into the tiles.
 */
export class GroundRenderer {
  private readonly chunks = new Map<number, Chunk>();
  private readonly scratch = makeSurface(R, R);
  private frame = 0;

  constructor(private readonly plan: GroundPlan) {}

  /** @param budget how many missing tiles may be built this frame */
  draw(
    ctx: CanvasRenderingContext2D,
    cam: FollowCamera,
    W: number,
    H: number,
    budget: number,
  ): void {
    this.frame++;
    // position of the screen centre in ground units, and a radius that covers the whole screen
    const [cxm, cym] = cam.toWorld(W / 2, H / 2);
    const wcx = cxm * VOX_PER_M;
    const wcy = cym * VOX_PER_M;
    // the screen is in game pixels, the tiles in ground units
    const vr = Math.hypot(W / 2, H / 2 / SQUASH) / COARSE_SCALE + 4;
    const reach = CS * 0.75 * COARSE_SCALE;
    cam.applyGroundTransform(ctx, VOX_PER_M);
    let left = budget;
    for (let cy = Math.floor((wcy - vr) / CS); cy <= Math.floor((wcy + vr) / CS); cy++)
      for (let cx = Math.floor((wcx - vr) / CS); cx <= Math.floor((wcx + vr) / CS); cx++) {
        const mx = ((cx + 0.5) * CS) / VOX_PER_M;
        const my = ((cy + 0.5) * CS) / VOX_PER_M;
        const sx = cam.screenX(mx, my);
        const sy = cam.screenY(mx, my);
        if (sx < -reach || sx > W + reach || sy < -reach || sy > H + reach) continue;
        const key = GroundRenderer.key(cx, cy);
        let ch = this.chunks.get(key);
        if (!ch) {
          if (left <= 0) continue;
          left--;
          ch = this.build(cx, cy);
          this.chunks.set(key, ch);
        }
        ch.lastUsed = this.frame;
        ctx.drawImage(ch.surface.canvas, ch.x0, ch.y0);
      }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if ((this.frame & 127) === 0) this.trim(320);
  }

  /** Leave a mark on the ground at a world position (metres). Only tiles that already exist are marked. */
  stamp(x: number, y: number, sizePx: number, cssColour: string): void {
    const px = x * VOX_PER_M;
    const py = y * VOX_PER_M;
    const ch = this.chunks.get(GroundRenderer.key(Math.floor(px / CS), Math.floor(py / CS)));
    if (!ch) return;
    ch.surface.ctx.fillStyle = cssColour;
    ch.surface.ctx.fillRect(
      Math.round(px - ch.x0 - sizePx / 2),
      Math.round(py - ch.y0 - sizePx / 2),
      sizePx,
      sizePx,
    );
  }

  private build(cx: number, cy: number): Chunk {
    const x0 = cx * CS - 1;
    const y0 = cy * CS - 1;
    const kinds = this.rasterise(cx * CS - M, cy * CS - M);
    const surface = makeSurface(S, S, true);
    const img = surface.ctx.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = (y + M - 1) * R + (x + M - 1);
        const kind = (kinds[i] ?? 0) as Ground;
        const c = groundColour(kind, x0 + x, y0 + y, GroundRenderer.surround(kinds, i, kind));
        const p = (y * S + x) * 4;
        d[p] = (c >> 16) & 255;
        d[p + 1] = (c >> 8) & 255;
        d[p + 2] = c & 255;
        d[p + 3] = 255;
      }
    surface.ctx.putImageData(img, 0, 0);
    return { surface, x0, y0, lastUsed: this.frame };
  }

  /** What lies next to pixel i of the material map. */
  private static surround(kinds: Uint8Array, i: number, kind: Ground): Surround {
    let next = kind;
    for (const o of [-1, 1, -R, R]) {
      const k = kinds[i + o];
      if (k !== undefined && k !== kind) {
        next = k as Ground;
        break;
      }
    }
    let shore = 99;
    if (kind === Ground.Sea || kind === Ground.Pool)
      for (const step of SHORE_STEPS) {
        const hit = [
          -step,
          step,
          -step * R,
          step * R,
          -step * (R + 1),
          step * (R + 1),
          step * (R - 1),
          -step * (R - 1),
        ].some((o) => {
          const k = kinds[i + o];
          return k !== undefined && k !== Ground.Sea && k !== Ground.Pool;
        });
        if (hit) {
          shore = step;
          break;
        }
      }
    return { edge: next !== kind, next, shore };
  }

  /** Which material covers each pixel round a tile: draw every layer as a mask and keep the last one that hits. */
  private rasterise(x0: number, y0: number): Uint8Array {
    const kinds = new Uint8Array(R * R);
    const g = this.scratch.ctx;
    for (let kind = 1; kind < GROUND_KINDS; kind++) {
      const shapes = (this.plan.layers[kind] ?? []).filter(
        (s) => s.x1 >= x0 && s.x0 <= x0 + R && s.y1 >= y0 && s.y0 <= y0 + R,
      );
      if (shapes.length === 0) continue;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, R, R);
      g.setTransform(1, 0, 0, 1, -x0, -y0);
      g.fillStyle = g.strokeStyle = '#000';
      g.lineJoin = 'round';
      g.lineCap = kind === Ground.Dash ? 'butt' : 'round';
      for (const s of shapes) GroundRenderer.trace(g, s);
      const a = g.getImageData(0, 0, R, R).data;
      for (let i = 0; i < R * R; i++) if ((a[i * 4 + 3] ?? 0) > 127) kinds[i] = kind;
    }
    return kinds;
  }

  private static trace(g: CanvasRenderingContext2D, s: GroundShape): void {
    g.beginPath();
    for (let i = 0; i < s.pts.length; i += 2) {
      const x = s.pts[i] ?? 0;
      const y = s.pts[i + 1] ?? 0;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    if (s.stroke > 0) {
      g.lineWidth = s.stroke;
      g.stroke();
    } else {
      g.closePath();
      g.fill();
    }
  }

  private trim(max: number): void {
    if (this.chunks.size <= max) return;
    const old = [...this.chunks.entries()].sort((p, q) => p[1].lastUsed - q[1].lastUsed);
    for (const [key] of old.slice(0, this.chunks.size - max)) this.chunks.delete(key);
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
