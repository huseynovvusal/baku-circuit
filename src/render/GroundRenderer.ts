import { shade, type Rgb } from '@/core/color';
import { hash3, vnoise } from '@/core/rng';
import { PX_PER_M } from '@/core/units';
import { Ground, GROUND_KINDS, type GroundPlan, type GroundShape } from '@/world/GroundPlan';
import { makeSurface, type Surface } from './canvas';
import type { FollowCamera } from './FollowCamera';
import { SQUASH } from './projection';

/** Chunk size in world pixels (25.6 m). */
const CS = 128;
/** One pixel of overlap on every side hides the seams between rotated chunks. */
const S = CS + 2;

interface Chunk {
  readonly surface: Surface;
  readonly x0: number;
  readonly y0: number;
  lastUsed: number;
}

const ASPHALT: readonly Rgb[] = [0x34343b, 0x3e3e46, 0x46464e, 0x53535c];
const RUBBER: readonly Rgb[] = [0x2c2c32, 0x35353c, 0x3b3b43, 0x46464e];
const STREET: readonly Rgb[] = [0x56565e, 0x60606a, 0x686872, 0x74747e];
const GRASS: readonly Rgb[] = [0x5a9447, 0x68a452, 0x78b45e];
const SEA: readonly Rgb[] = [0x3b78a8, 0x4686b6, 0x5596c4, 0x8fc0de];

/**
 * Paints the ground as a cache of small textured tiles. A tile is rasterised once from the GroundPlan
 * (which material is where), textured pixel by pixel, and then only drawn with the camera transform.
 * Skid marks are stamped straight into the tiles.
 */
export class GroundRenderer {
  private readonly chunks = new Map<number, Chunk>();
  private readonly scratch = makeSurface(S, S);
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
    // world pixel position of the screen centre, and a radius that covers the whole screen
    const [cxm, cym] = cam.toWorld(W / 2, H / 2);
    const wcx = cxm * PX_PER_M;
    const wcy = cym * PX_PER_M;
    const vr = Math.hypot(W / 2, H / 2 / SQUASH) + 4;
    const reach = CS * 0.75;
    cam.applyGroundTransform(ctx);
    let left = budget;
    for (let cy = Math.floor((wcy - vr) / CS); cy <= Math.floor((wcy + vr) / CS); cy++)
      for (let cx = Math.floor((wcx - vr) / CS); cx <= Math.floor((wcx + vr) / CS); cx++) {
        const mx = ((cx + 0.5) * CS) / PX_PER_M;
        const my = ((cy + 0.5) * CS) / PX_PER_M;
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
    const px = x * PX_PER_M;
    const py = y * PX_PER_M;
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
    const kinds = this.rasterise(x0, y0);
    const surface = makeSurface(S, S, true);
    const img = surface.ctx.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const c = GroundRenderer.texture((kinds[y * S + x] ?? 0) as Ground, x0 + x, y0 + y);
        const p = (y * S + x) * 4;
        d[p] = (c >> 16) & 255;
        d[p + 1] = (c >> 8) & 255;
        d[p + 2] = c & 255;
        d[p + 3] = 255;
      }
    surface.ctx.putImageData(img, 0, 0);
    return { surface, x0, y0, lastUsed: this.frame };
  }

  /** Which material covers each pixel of a tile: draw every layer as a mask and keep the last one that hits. */
  private rasterise(x0: number, y0: number): Uint8Array {
    const kinds = new Uint8Array(S * S);
    const g = this.scratch.ctx;
    for (let kind = 1; kind < GROUND_KINDS; kind++) {
      const shapes = (this.plan.layers[kind] ?? []).filter(
        (s) => s.x1 >= x0 && s.x0 <= x0 + S && s.y1 >= y0 && s.y0 <= y0 + S,
      );
      if (shapes.length === 0) continue;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, S, S);
      g.setTransform(1, 0, 0, 1, -x0, -y0);
      g.fillStyle = g.strokeStyle = '#000';
      g.lineJoin = g.lineCap = 'round';
      for (const s of shapes) GroundRenderer.trace(g, s);
      const a = g.getImageData(0, 0, S, S).data;
      for (let i = 0; i < S * S; i++) if ((a[i * 4 + 3] ?? 0) > 127) kinds[i] = kind;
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

  /** The colour of one ground pixel. wx, wy are world pixels, so the texture never swims. */
  private static texture(kind: Ground, wx: number, wy: number): Rgb {
    const h = hash3(wx, wy, 7);
    const hv = h & 255;
    const speckle = (pal: readonly Rgb[]): Rgb => {
      const c = hv < 22 ? pal[0] : hv < 44 ? pal[2] : hv < 49 ? pal[3] : pal[1];
      return vnoise(wx / 40, wy / 40, 12) > 0.66 ? shade(c ?? 0, 0.93) : (c ?? 0);
    };
    switch (kind) {
      case Ground.Track:
        return speckle(ASPHALT);
      case Ground.Rubber:
        return vnoise(wx / 18, wy / 18, 3) > 0.35 ? speckle(RUBBER) : speckle(ASPHALT);
      case Ground.Street:
        return speckle(STREET);
      case Ground.Line:
        return hv < 16 ? (ASPHALT[2] ?? 0) : hv < 60 ? 0xd9d7cf : 0xecebe4;
      case Ground.KerbRed:
        return hv < 40 ? 0xb83029 : 0xcf3a31;
      case Ground.KerbWhite:
        return hv < 40 ? 0xdcdbd4 : 0xefeee8;
      case Ground.Chequer:
        return ((wx >> 1) + (wy >> 1)) & 1 ? 0xf0efe9 : 0x1d1d22;
      case Ground.Grass: {
        const v = vnoise(wx / 14, wy / 14, 5) * 2.2 + ((h >> 8) & 255) / 255 - 0.5;
        return GRASS[v < 0.7 ? 0 : v < 1.6 ? 1 : 2] ?? 0;
      }
      case Ground.Sea:
      case Ground.Pool: {
        const v = vnoise(wx / 30, wy / 22, 9) * 3;
        if ((wy + Math.floor(vnoise(wx / 9, wy / 30, 2) * 12)) % 13 === 0 && hv < 150)
          return SEA[3] ?? 0;
        return SEA[Math.min(2, Math.floor(v))] ?? 0;
      }
      case Ground.Footprint:
        return 0x80766a;
      case Ground.Paving:
      default: {
        // paving slabs, 2 m squares
        if (wx % 10 === 0 || wy % 10 === 0) return 0xb9b09c;
        const v = vnoise(wx / 50, wy / 50, 21);
        return hv < 18 ? 0xc2b9a4 : v > 0.6 ? 0xd2c9b4 : 0xcbc2ad;
      }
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
