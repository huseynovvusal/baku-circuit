import { clamp } from '@/core/vec';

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
    this.zoom = clamp(this.zoom * factor, 0.05, 8);
  }
}
