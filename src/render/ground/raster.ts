import type { GroundShape, ShapeLayer } from '@/world/GroundPlan';

/**
 * Turns shape layers into per-pixel masks with the 2D canvas. Up to three layers go through one draw and one
 * readback: each layer is drawn additively into its own colour channel on black, and a channel value over
 * half means the layer covers that pixel (antialiased edges become clean pixel edges). For additive layers
 * the channel value itself is kept.
 */
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class LayerRaster {
  private readonly ctx: Ctx2D;

  /**
   * @param size raster pixels per side
   * @param scale raster pixels per ground pixel (below 1 for a coarse preview: 0.25 covers 4 x 4 ground pixels
   *   with one raster pixel)
   */
  constructor(
    readonly size: number,
    readonly scale = 1,
  ) {
    // an OffscreenCanvas works in a worker too; a page without one gets a detached canvas element
    const ctx =
      typeof OffscreenCanvas === 'undefined'
        ? createCanvas(size).getContext('2d', { alpha: false, willReadFrequently: true })
        : new OffscreenCanvas(size, size).getContext('2d', {
            alpha: false,
            willReadFrequently: true,
          });
    if (!ctx) throw new Error('2D canvas is not available');
    this.ctx = ctx;
  }

  /**
   * Draw up to three layers over the square (x0, y0)..(x0 + size / scale, y0 + size / scale), ground pixels.
   * @param weighted use each shape's weight as its channel value (otherwise 255)
   * @returns RGBA pixels, or null when no layer has a shape there
   */
  draw(
    x0: number,
    y0: number,
    layers: readonly (ShapeLayer | undefined)[],
    weighted = false,
  ): Uint8ClampedArray | null {
    const R = this.size;
    const k = this.scale;
    const span = R / k;
    const hits = layers.map((l) => l?.query(x0, y0, x0 + span, y0 + span) ?? []);
    if (hits.every((h) => h.length === 0)) return null;
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, R, R);
    g.globalCompositeOperation = 'lighter';
    g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    g.lineJoin = 'round';
    // in a coarse raster a line keeps at least one raster pixel of width, so thin paint does not break up
    const minStroke = k < 1 ? 1 / k : 0;
    hits.forEach((shapes, ch) => {
      for (const s of shapes) {
        const v = weighted ? s.weight : 255;
        const colour = `rgb(${String(ch === 0 ? v : 0)},${String(ch === 1 ? v : 0)},${String(ch === 2 ? v : 0)})`;
        g.fillStyle = g.strokeStyle = colour;
        g.lineCap = s.butt ? 'butt' : 'round';
        trace(g, s, minStroke);
      }
    });
    return g.getImageData(0, 0, R, R).data;
  }
}

function createCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

function trace(g: Ctx2D, s: GroundShape, minStroke: number): void {
  g.beginPath();
  for (let i = 0; i < s.pts.length; i += 2) {
    const x = s.pts[i] ?? 0;
    const y = s.pts[i + 1] ?? 0;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  if (s.stroke > 0) {
    g.lineWidth = Math.max(s.stroke, minStroke);
    g.stroke();
  } else {
    g.closePath();
    g.fill();
  }
}

/**
 * Rasterise layers 1..count-1 of a stack into a kind map (0 where no layer covers a pixel); later layers win.
 */
export function rasteriseKinds(
  raster: LayerRaster,
  x0: number,
  y0: number,
  layers: readonly ShapeLayer[],
  out: Uint8Array,
): void {
  out.fill(0);
  const n = raster.size * raster.size;
  for (let first = 1; first < layers.length; first += 3) {
    const group = [layers[first], layers[first + 1], layers[first + 2]];
    const px = raster.draw(x0, y0, group);
    if (!px) continue;
    for (let ch = 0; ch < 3; ch++) {
      const kind = first + ch;
      if (kind >= layers.length || !group[ch]) continue;
      for (let i = 0; i < n; i++) if ((px[i * 4 + ch] ?? 0) > 127) out[i] = kind;
    }
  }
}

/** Rasterise one additive layer into a 0..255 density map. */
export function rasteriseDensity(
  raster: LayerRaster,
  x0: number,
  y0: number,
  layer: ShapeLayer,
  out: Uint8Array,
): void {
  out.fill(0);
  const px = raster.draw(x0, y0, [layer], true);
  if (!px) return;
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4] ?? 0;
}
