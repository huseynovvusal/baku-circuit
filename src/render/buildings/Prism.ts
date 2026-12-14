import { PX_PER_M } from '@/core/units';
import { SQUASH } from '../projection';
import type { FacadeStrip } from './FacadePainter';
import { edgeLength, wallShadeLevel, type Ring } from './geometry';
import type { RoofTexture } from './RoofPainter';
import type { Skin } from './skins';

/** Local metres to screen pixels at ground level: (m11 x + m21 y + tx, m12 x + m22 y + ty). */
export interface LocalMatrix {
  readonly m11: number;
  readonly m12: number;
  readonly m21: number;
  readonly m22: number;
  readonly tx: number;
  readonly ty: number;
}

/** Walls that meet at more than this angle get a corner line, degrees. */
const CORNER_DEG = 33;

/**
 * One extruded block of a building, ready to draw: its outline, where the outline is on screen this frame,
 * which walls face the viewer and how bright they are, and its textures once they have been painted.
 */
export class Prism {
  readonly n: number;
  /** wall lengths, pixels */
  readonly lengthsPx: Float32Array;
  /** 1 where the outline turns sharply at a vertex */
  readonly corner: Uint8Array;
  /** screen position of the outline at ground level, this frame */
  readonly sx: Float32Array;
  readonly sy: Float32Array;
  /** per wall, this frame: turned to the viewer, and its brightness step */
  readonly facing: Uint8Array;
  readonly shade: Uint8Array;
  /** how far the bottom and the top are lifted on screen, and the wall height, pixels */
  readonly basePx: number;
  readonly topPx: number;
  readonly wallPx: number;
  strip: FacadeStrip | null = null;
  roof: RoofTexture | null = null;

  constructor(
    readonly ring: Ring,
    readonly z0: number,
    readonly z1: number,
    readonly skin: Skin,
    readonly seed: number,
  ) {
    const n = ring.length >> 1;
    this.n = n;
    this.lengthsPx = new Float32Array(n);
    this.corner = new Uint8Array(n);
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    this.facing = new Uint8Array(n);
    this.shade = new Uint8Array(n);
    this.topPx = Math.round(z1 * PX_PER_M);
    this.wallPx = Math.max(1, Math.round((z1 - z0) * PX_PER_M));
    this.basePx = this.topPx - this.wallPx;
    const limit = Math.cos((CORNER_DEG * Math.PI) / 180);
    for (let i = 0; i < n; i++) {
      this.lengthsPx[i] = edgeLength(ring, i) * PX_PER_M;
      const h = (i + n - 1) % n;
      const j = (i + 1) % n;
      const ux = (ring[2 * i] ?? 0) - (ring[2 * h] ?? 0);
      const uy = (ring[2 * i + 1] ?? 0) - (ring[2 * h + 1] ?? 0);
      const vx = (ring[2 * j] ?? 0) - (ring[2 * i] ?? 0);
      const vy = (ring[2 * j + 1] ?? 0) - (ring[2 * i + 1] ?? 0);
      const dot = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
      this.corner[i] = dot < limit ? 1 : 0;
    }
  }

  /** Work out where the outline is on screen and which walls can be seen. */
  project(m: LocalMatrix): void {
    const { ring, n, sx, sy } = this;
    for (let i = 0; i < n; i++) {
      const x = ring[2 * i] ?? 0;
      const y = ring[2 * i + 1] ?? 0;
      sx[i] = m.m11 * x + m.m21 * y + m.tx;
      sy[i] = m.m12 * x + m.m22 * y + m.ty;
    }
    for (let i = 0; i < n; i++) {
      const j = i + 1 === n ? 0 : i + 1;
      const dx = (sx[j] ?? 0) - (sx[i] ?? 0);
      const dy = (sy[j] ?? 0) - (sy[i] ?? 0);
      // an anticlockwise outline shows the viewer the walls that run from left to right
      this.facing[i] = dx > 0.02 ? 1 : 0;
      this.shade[i] = wallShadeLevel(dx, dy / SQUASH);
    }
  }
}
