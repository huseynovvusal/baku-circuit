import type { Pt } from '@/world/types';

const SIZE = 132;
const PAD = 10;

/** A small north-up outline of the lap with a dot for the car. */
export class Minimap {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly outline = document.createElement('canvas');
  private readonly scale: number;
  private readonly ox: number;
  private readonly oy: number;
  private last = '';

  constructor(parent: HTMLElement, points: readonly Pt[]) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const px = Math.round(SIZE * dpr);
    for (const c of [this.canvas, this.outline]) c.width = c.height = px;
    this.canvas.className = 'minimap';
    this.canvas.style.width = this.canvas.style.height = `${String(SIZE)}px`;
    const ctx = this.canvas.getContext('2d');
    const pen = this.outline.getContext('2d');
    if (!ctx || !pen) throw new Error('2D canvas is not available');
    this.ctx = ctx;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of points) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    this.scale = (px - 2 * PAD * dpr) / Math.max(x1 - x0, y1 - y0, 1);
    this.ox = (px - (x1 - x0) * this.scale) / 2 - x0 * this.scale;
    this.oy = (px - (y1 - y0) * this.scale) / 2 - y0 * this.scale;
    pen.lineJoin = pen.lineCap = 'round';
    for (const [width, colour] of [
      [4 * dpr, 'rgba(17,19,26,0.9)'],
      [1.8 * dpr, '#f3f0e6'],
    ] as const) {
      pen.beginPath();
      points.forEach(([x, y], i) => {
        if (i === 0) pen.moveTo(x * this.scale + this.ox, y * this.scale + this.oy);
        else pen.lineTo(x * this.scale + this.ox, y * this.scale + this.oy);
      });
      pen.closePath();
      pen.lineWidth = width;
      pen.strokeStyle = colour;
      pen.stroke();
    }
    const start = points[0];
    if (start) {
      pen.fillStyle = '#e0262c';
      pen.fillRect(
        start[0] * this.scale + this.ox - 2 * dpr,
        start[1] * this.scale + this.oy - 2 * dpr,
        4 * dpr,
        4 * dpr,
      );
    }
    this.dot = 3.2 * dpr;
    parent.append(this.canvas);
  }

  private readonly dot: number;

  /** Move the car's dot; world metres. */
  update(x: number, y: number): void {
    const px = Math.round(x * this.scale + this.ox);
    const py = Math.round(y * this.scale + this.oy);
    const key = `${String(px)},${String(py)}`;
    if (key === this.last) return;
    this.last = key;
    const g = this.ctx;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.outline, 0, 0);
    g.fillStyle = '#11131a';
    g.beginPath();
    g.arc(px, py, this.dot + 1.5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#f2c230';
    g.beginPath();
    g.arc(px, py, this.dot, 0, Math.PI * 2);
    g.fill();
  }
}
