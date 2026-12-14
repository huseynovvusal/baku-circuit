import { css, mix, shade, type Rgb } from '@/core/color';
import { hash3 } from '@/core/rng';
import { VOX_PER_M } from '@/core/units';
import { makeSurface } from '../canvas';
import { OUTLINE_CSS } from '../projection';
import { ringBox, type Ring } from './geometry';
import { placeRoofDetails, type RoofDetail } from './roofDetails';
import type { RoofSpec } from './skins';

/** Roofs are painted on the coarse grid, like the ground they are drawn like. */
export const ROOF_TEXELS_PER_M = VOX_PER_M;
/** Clear texels around the roof in its image. */
const PAD = 2;

/**
 * The roof of one block as an image in the building's local frame, on the coarse grid, with hard
 * edges. It is drawn turned and squashed like the ground, lifted to the height of the roof.
 */
export class RoofTexture {
  readonly bytes: number;

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** position of texel (0, 0) in the local frame, texels */
    readonly x0: number,
    readonly y0: number,
  ) {
    this.bytes = canvas.width * canvas.height * 4;
  }
}

/** Paints roof textures: outline mask, parapet band, a speckled field and the things standing on it. */
export class RoofPainter {
  /** Pixels a roof of this outline takes, for budgeting before painting. */
  static cost(ring: Ring): number {
    const box = ringBox(ring);
    return (
      (Math.ceil((box.x1 - box.x0) * ROOF_TEXELS_PER_M) + 2 * PAD) *
      (Math.ceil((box.y1 - box.y0) * ROOF_TEXELS_PER_M) + 2 * PAD)
    );
  }

  paint(ring: Ring, spec: RoofSpec, seed: number): RoofTexture {
    const box = ringBox(ring);
    const w = Math.ceil((box.x1 - box.x0) * ROOF_TEXELS_PER_M) + 2 * PAD;
    const h = Math.ceil((box.y1 - box.y0) * ROOF_TEXELS_PER_M) + 2 * PAD;
    const x0 = box.x0 * ROOF_TEXELS_PER_M - PAD;
    const y0 = box.y0 * ROOF_TEXELS_PER_M - PAD;
    const { canvas, ctx } = makeSurface(w, h);
    this.mask(ctx, ring, x0, y0, spec.parapetPx);
    const img = ctx.getImageData(0, 0, w, h);
    RoofPainter.colour(img.data, w, h, spec, seed);
    ctx.putImageData(img, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    for (const d of placeRoofDetails(ring, spec.details, seed))
      RoofPainter.detail(ctx, d, x0, y0, spec);
    ctx.globalCompositeOperation = 'source-over';
    return new RoofTexture(canvas, x0, y0);
  }

  /**
   * Red marks the roof, green the parapet band along its edge and blue one more pixel inside the band.
   * The three are drawn smooth and cut to hard pixels afterwards.
   */
  private mask(
    ctx: CanvasRenderingContext2D,
    ring: Ring,
    x0: number,
    y0: number,
    parapetPx: number,
  ): void {
    ctx.beginPath();
    for (let i = 0; i < ring.length; i += 2) {
      const x = (ring[i] ?? 0) * ROOF_TEXELS_PER_M - x0;
      const y = (ring[i + 1] ?? 0) * ROOF_TEXELS_PER_M - y0;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.lineJoin = 'miter';
    ctx.fillStyle = ctx.strokeStyle = '#f00';
    ctx.fill();
    // half a pixel more all round, so the roof always reaches the outline drawn on top of its edge
    ctx.lineWidth = 1;
    ctx.stroke();
    if (parapetPx <= 0) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#0f0';
    ctx.lineWidth = parapetPx * 2;
    ctx.stroke();
    ctx.strokeStyle = '#00f';
    ctx.lineWidth = parapetPx * 2 + 2;
    ctx.stroke();
    ctx.globalCompositeOperation = 'source-over';
  }

  private static colour(
    d: Uint8ClampedArray,
    w: number,
    h: number,
    spec: RoofSpec,
    seed: number,
  ): void {
    const parapet = spec.parapet;
    const parapetDark = shade(parapet, 0.93);
    const gutter = shade(spec.field[0], 0.8);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        if ((d[p] ?? 0) < 128) {
          d[p] = d[p + 1] = d[p + 2] = d[p + 3] = 0;
          continue;
        }
        const roll = hash3(x, y, seed) & 255;
        let c: Rgb;
        if ((d[p + 1] ?? 0) >= 128) c = roll < 26 ? parapetDark : parapet;
        else if ((d[p + 2] ?? 0) >= 128) c = gutter;
        else c = RoofPainter.field(spec, x, y, roll);
        d[p] = (c >> 16) & 255;
        d[p + 1] = (c >> 8) & 255;
        d[p + 2] = c & 255;
        d[p + 3] = 255;
      }
  }

  private static field(spec: RoofSpec, x: number, y: number, roll: number): Rgb {
    const [dark, mid, light] = spec.field;
    switch (spec.pattern) {
      case 'metal':
        // standing seams along the long side of the building
        return y % 6 === 0 ? dark : roll < 14 ? light : mid;
      case 'slab':
        return x % 16 === 0 || y % 16 === 0 ? dark : roll < 18 ? light : mid;
      case 'carpet': {
        const v = y % 14;
        if (v < 2) return spec.parapet;
        if (v === 2 || v === 13) return light;
        return (x + v * 2) % 12 < 2 ? dark : mid;
      }
      default:
        return roll < 22 ? dark : roll < 44 ? light : mid;
    }
  }

  private static detail(
    ctx: CanvasRenderingContext2D,
    d: RoofDetail,
    x0: number,
    y0: number,
    spec: RoofSpec,
  ): void {
    const x = Math.round(d.x * ROOF_TEXELS_PER_M - x0);
    const y = Math.round(d.y * ROOF_TEXELS_PER_M - y0);
    const w = Math.round(d.w * ROOF_TEXELS_PER_M);
    const h = Math.round(d.h * ROOF_TEXELS_PER_M);
    const box = (colour: Rgb | string, bx: number, by: number, bw: number, bh: number): void => {
      ctx.fillStyle = typeof colour === 'string' ? colour : css(colour);
      ctx.fillRect(bx, by, bw, bh);
    };
    box(OUTLINE_CSS, x - 1, y - 1, w + 2, h + 2);
    switch (d.kind) {
      case 'stair':
        box(mix(spec.parapet, 0xffffff, 0.1), x, y, w, h);
        box(shade(spec.parapet, 0.86), x, y + h - 3, w, 3);
        box(shade(spec.parapet, 0.5), x + 2, y + h - 3, 5, 3);
        break;
      case 'vent':
        box(0x8d9298, x, y, w, h);
        box(0x4b4f56, x + 2, y + 2, w - 4, h - 4);
        break;
      case 'unit':
        box(0xc9ced2, x, y, w, h);
        box(0x6e747a, x + 2, y + 2, 6, 6);
        box(0xaab0b6, x + 10, y + 2, w - 12, 1);
        box(0xaab0b6, x + 10, y + 4, w - 12, 1);
        break;
      case 'skylight':
        box(0xe6e8ea, x, y, w, h);
        for (let px = x + 1; px + 4 <= x + w; px += 5)
          for (let py = y + 1; py + 4 <= y + h; py += 5) box(0x6f9fb8, px, py, 4, 4);
        break;
      case 'chimney':
        box(shade(spec.parapet, 0.9), x, y, w, h);
        box(0x3a3632, x + 2, y + 2, w - 4, h - 4);
        break;
    }
  }
}
