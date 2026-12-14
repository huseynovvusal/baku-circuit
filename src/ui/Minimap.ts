import type { Pt } from '@/world/types';

const SIZE = 168;
const PAD = 12;

/** A car on the map: where it is and how its dot looks. */
export interface MapCar {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

/** A north-up outline of the lap with a dot per car in its team colour; leader and player are marked. */
export class Minimap {
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly outline = document.createElement('canvas');
  private readonly scale: number;
  private readonly ox: number;
  private readonly oy: number;
  private readonly dot: number;
  private readonly dpr: number;
  private last = '';

  /** @param colours CSS colour of each car's dot by car id */
  constructor(
    parent: HTMLElement,
    points: readonly Pt[],
    private readonly colours: ReadonlyMap<number, string>,
  ) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.dpr = dpr;
    const px = Math.round(SIZE * dpr);
    for (const c of [this.canvas, this.outline]) c.width = c.height = px;
    this.canvas.className = 'minimap';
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
      [5 * dpr, 'rgba(0,0,0,0.55)'],
      [2.2 * dpr, '#e9e7e0'],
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
    const next = points[3];
    if (start && next) {
      // the start line: a short chequered bar across the track
      const a = Math.atan2(next[1] - start[1], next[0] - start[0]) + Math.PI / 2;
      const sx = start[0] * this.scale + this.ox;
      const sy = start[1] * this.scale + this.oy;
      pen.strokeStyle = '#ffffff';
      pen.lineWidth = 2 * dpr;
      pen.beginPath();
      pen.moveTo(sx - Math.cos(a) * 5 * dpr, sy - Math.sin(a) * 5 * dpr);
      pen.lineTo(sx + Math.cos(a) * 5 * dpr, sy + Math.sin(a) * 5 * dpr);
      pen.stroke();
    }
    this.dot = 3 * dpr;
    parent.append(this.canvas);
  }

  /** Redraw the dots; positions in world metres, the field in race order (leader first). */
  update(cars: readonly MapCar[], leaderId: number | null, playerId: number): void {
    let key = '';
    for (const c of cars)
      key += `${String(Math.round(c.x * this.scale + this.ox))},${String(Math.round(c.y * this.scale + this.oy))};`;
    key += String(leaderId);
    if (key === this.last) return;
    this.last = key;
    const g = this.ctx;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.outline, 0, 0);
    let player: MapCar | null = null;
    let leader: MapCar | null = null;
    // back to front: the leader ends on top of the pack
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      if (!c) continue;
      if (c.id === playerId) player = c;
      if (c.id === leaderId) leader = c;
      this.disc(c, this.dot, this.colours.get(c.id) ?? '#cccccc', 1.2 * this.dpr);
    }
    if (leader && leader !== player) this.ring(leader, '#ffffff');
    if (player) {
      this.disc(player, this.dot * 1.35, this.colours.get(player.id) ?? '#f2c230', 1.6 * this.dpr);
      this.ring(player, '#f5d22c');
    }
  }

  private px(c: MapCar): [number, number] {
    return [c.x * this.scale + this.ox, c.y * this.scale + this.oy];
  }

  private disc(c: MapCar, r: number, fill: string, edge: number): void {
    const g = this.ctx;
    const [x, y] = this.px(c);
    g.fillStyle = '#0c0d12';
    g.beginPath();
    g.arc(x, y, r + edge, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  private ring(c: MapCar, colour: string): void {
    const g = this.ctx;
    const [x, y] = this.px(c);
    g.strokeStyle = colour;
    g.lineWidth = 1.6 * this.dpr;
    g.beginPath();
    g.arc(x, y, this.dot * 2.3, 0, Math.PI * 2);
    g.stroke();
  }
}
