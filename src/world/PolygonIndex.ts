import type { Pt } from './types';

/** Even-odd test: is (x, y) inside the polygon? */
export function pointInPolygon(x: number, y: number, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (!a || !b) continue;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside;
  }
  return inside;
}

/** Shortest distance from a point to an open polyline. */
export function distanceToPolyline(x: number, y: number, line: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / len2));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t));
  }
  return best;
}

/** Answers "is this point inside any of these polygons?" quickly, using a grid of bounding boxes. */
export class PolygonIndex {
  private readonly cells = new Map<number, (readonly Pt[])[]>();

  constructor(
    polygons: readonly (readonly Pt[])[],
    private readonly cell = 32,
  ) {
    for (const poly of polygons) {
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const [x, y] of poly) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++)
        for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) {
          const key = PolygonIndex.key(cx, cy);
          const list = this.cells.get(key);
          if (list) list.push(poly);
          else this.cells.set(key, [poly]);
        }
    }
  }

  contains(x: number, y: number): boolean {
    const list = this.cells.get(
      PolygonIndex.key(Math.floor(x / this.cell), Math.floor(y / this.cell)),
    );
    return list !== undefined && list.some((poly) => pointInPolygon(x, y, poly));
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
