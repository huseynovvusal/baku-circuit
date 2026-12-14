import { Paint, type ShapeLayer, type Surface } from '@/world/GroundPlan';
import { groundColour, type GroundPixel } from '../GroundTexture';
import { edgeField } from './edgeField';
import { LayerRaster, rasteriseDensity, rasteriseKinds } from './raster';

/** Tile size in ground pixels (8 m). The ground is painted at full detail: one ground pixel = one game pixel. */
export const CS = 128;
/** One pixel of overlap on every side hides the seams between rotated tiles. */
export const S = CS + 2;
/** Extra pixels rasterised round a tile, so pixels near its edge still see their neighbours. */
const M = 8;
const R = CS + 2 * M;
/** How far edge effects (kerb stones, shore foam) look, pixels. */
const EDGE_CAP = M;
/**
 * Ground pixels per pixel of a coarse stand-in tile. At 2 it is hard to tell from the full tile in motion
 * and costs about 40 % of one (quarter resolution costs 25 % but breaks the edge lines into blobs).
 */
export const Q = 2;
/** Coarse tile size in its own pixels, with one pixel (Q ground pixels) of overlap on every side. */
export const QS = CS / Q + 2;

/** The shape layers a tile is painted from (a GroundPlan, or a copy of one in a worker). */
export interface TileLayers {
  readonly surfaces: readonly ShapeLayer[];
  readonly paints: readonly ShapeLayer[];
  readonly rubberLayer: ShapeLayer;
}

const isKerb = (p: number): boolean => p === Paint.KerbRed || p === Paint.KerbWhite;
/** Paint p ends next to a pixel with paint q (red and white kerb blocks count as one kerb). */
const endsAt = (p: number, q: number | undefined): boolean =>
  q !== p && !(isKerb(p) && isKerb(q ?? 0));

/** RGB to the 32-bit word of an RGBA ImageData pixel (little-endian ABGR). */
const word = (c: number): number =>
  0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);

/**
 * Paints ground tiles into pixel arrays: rasterises the shape layers round a tile, works out the edges and
 * textures every pixel. Runs on the main thread or in a worker (it needs only an OffscreenCanvas there).
 * Tile (cx, cy) covers ground pixels cx * CS .. (cx + 1) * CS plus the overlap.
 */
export class TilePainter {
  private readonly raster = new LayerRaster(R);
  private readonly surfaceMap = new Uint8Array(R * R);
  private readonly paintMap = new Uint8Array(R * R);
  private readonly rubberMap = new Uint8Array(R * R);
  private readonly dist = new Uint8Array(R * R);
  private readonly next = new Uint8Array(R * R);
  private readonly coarseRaster = new LayerRaster(QS, 1 / Q);
  private readonly coarseSurface = new Uint8Array(QS * QS);
  private readonly coarsePaint = new Uint8Array(QS * QS);
  private readonly coarseRubber = new Uint8Array(QS * QS);
  private readonly pixel: GroundPixel = {
    surface: 0 as Surface,
    paint: Paint.None,
    rubber: 0,
    dist: 0,
    next: 0 as Surface,
    paintEdge: false,
  };

  constructor(private readonly layers: TileLayers) {}

  /** The full tile, S x S pixels; its top-left corner is ground pixel (cx * CS - 1, cy * CS - 1). */
  paint(cx: number, cy: number): Uint32Array<ArrayBuffer> {
    const rx = cx * CS - M;
    const ry = cy * CS - M;
    const L = this.layers;
    rasteriseKinds(this.raster, rx, ry, L.surfaces, this.surfaceMap);
    rasteriseKinds(this.raster, rx, ry, L.paints, this.paintMap);
    rasteriseDensity(this.raster, rx, ry, L.rubberLayer, this.rubberMap);
    edgeField(this.surfaceMap, R, EDGE_CAP, this.dist, this.next);
    const x0 = cx * CS - 1;
    const y0 = cy * CS - 1;
    const out = new Uint32Array(S * S);
    const px = this.pixel;
    const paint = this.paintMap;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = (y + M - 1) * R + (x + M - 1);
        const p = paint[i] ?? 0;
        px.surface = (this.surfaceMap[i] ?? 0) as Surface;
        px.paint = p as Paint;
        px.rubber = this.rubberMap[i] ?? 0;
        px.dist = this.dist[i] ?? EDGE_CAP;
        px.next = (this.next[i] ?? 0) as Surface;
        px.paintEdge =
          p !== 0 &&
          (endsAt(p, paint[i - 1]) ||
            endsAt(p, paint[i + 1]) ||
            endsAt(p, paint[i - R]) ||
            endsAt(p, paint[i + R]));
        out[y * S + x] = word(groundColour(px, x0 + x, y0 + y));
      }
    return out;
  }

  /**
   * A cheap stand-in at half the resolution, QS x QS pixels from ground pixel (cx * CS - Q, cy * CS - Q):
   * the right surfaces, paint and rubber in their texture colours, without surface outlines, kerb stone
   * edges or shore foam (no edge field).
   */
  paintCoarse(cx: number, cy: number): Uint32Array<ArrayBuffer> {
    const x0 = cx * CS - Q;
    const y0 = cy * CS - Q;
    const L = this.layers;
    rasteriseKinds(this.coarseRaster, x0, y0, L.surfaces, this.coarseSurface);
    rasteriseKinds(this.coarseRaster, x0, y0, L.paints, this.coarsePaint);
    rasteriseDensity(this.coarseRaster, x0, y0, L.rubberLayer, this.coarseRubber);
    const out = new Uint32Array(QS * QS);
    const px = this.pixel;
    px.dist = EDGE_CAP;
    px.paintEdge = false;
    for (let y = 0; y < QS; y++)
      for (let x = 0; x < QS; x++) {
        const i = y * QS + x;
        px.surface = (this.coarseSurface[i] ?? 0) as Surface;
        px.next = px.surface;
        px.paint = (this.coarsePaint[i] ?? 0) as Paint;
        px.rubber = this.coarseRubber[i] ?? 0;
        // the block's first ground pixel: slab joints (every 8 pixels) still land on a block
        out[i] = word(groundColour(px, x0 + x * Q, y0 + y * Q));
      }
    return out;
  }
}
