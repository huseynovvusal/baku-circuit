import { clamp } from '@/core/vec';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 8;

/** Axis-aligned bounds of a point list. Throws on an empty list. */
export function boundsOf(points: readonly (readonly [number, number])[]): Bounds {
  if (points.length === 0) throw new RangeError('boundsOf on an empty list');
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    b.minX = Math.min(b.minX, x);
    b.minY = Math.min(b.minY, y);
    b.maxX = Math.max(b.maxX, x);
    b.maxY = Math.max(b.maxY, y);
  }
  return b;
}

/** 2D camera: world metres -> screen pixels. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 0.4;

  toScreen(wx: number, wy: number, w: number, h: number): [number, number] {
    return [(wx - this.x) * this.zoom + w / 2, (wy - this.y) * this.zoom + h / 2];
  }

  pan(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.zoom;
    this.y -= dyPx / this.zoom;
  }

  zoomAt(factor: number): void {
    this.setZoom(this.zoom * factor);
  }

  setZoom(zoom: number): void {
    this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  }

  /** Centre on the bounds and zoom so they fill the screen minus a margin (0..1 of each side). */
  fit(b: Bounds, w: number, h: number, margin = 0.06): void {
    this.x = (b.minX + b.maxX) / 2;
    this.y = (b.minY + b.maxY) / 2;
    const usable = 1 - 2 * margin;
    const zx = (w * usable) / Math.max(1, b.maxX - b.minX);
    const zy = (h * usable) / Math.max(1, b.maxY - b.minY);
    this.setZoom(Math.min(zx, zy));
  }
}
