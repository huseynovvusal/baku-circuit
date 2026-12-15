import { clamp } from '@/core/math';
import type { WallSegment } from '@/world/TrackWalls';
import type { Car } from './Car';
import type { SimEvent } from './types';

const CELL = 8;
/** How much speed along the wall survives a hit, and how much bounces back. */
const SLIDE_KEEP = 0.9;
const BOUNCE = 0.2;
const MIN_REPORTED_IMPACT = 1.5;
/** A wall reaches this far past its ends along its line, metres (a circle that touches the end is held). */
const END_REACH = 3;

/**
 * Keeps cars inside the barriers. Wall segments sit in a uniform grid; a car is three circles along its body.
 *
 * Which side of a wall a car belongs to is decided by where it was at the start of the tick: a wall only
 * claims a body circle whose centre started on its front (track) side. That keeps a car on its own side of
 * two walls that stand back to back, however close (the barriers of two parts of the lap, the pit wall and
 * the track barrier), and catches a car that went through a wall in one tick, however far it got.
 */
export class WallCollider {
  private readonly cells = new Map<number, WallSegment[]>();

  constructor(segments: readonly WallSegment[]) {
    for (const s of segments) {
      const x0 = Math.floor(Math.min(s.ax, s.bx) / CELL);
      const x1 = Math.floor(Math.max(s.ax, s.bx) / CELL);
      const y0 = Math.floor(Math.min(s.ay, s.by) / CELL);
      const y1 = Math.floor(Math.max(s.ay, s.by) / CELL);
      for (let cy = y0; cy <= y1; cy++)
        for (let cx = x0; cx <= x1; cx++) {
          const key = WallCollider.key(cx, cy);
          const list = this.cells.get(key);
          if (list) list.push(s);
          else this.cells.set(key, [s]);
        }
    }
  }

  /**
   * Push the car out of any wall it touches and take the speed into the wall away.
   * (fromX, fromY, fromHeading) is where the car was at the start of the tick; without it the car is taken
   * not to have moved.
   */
  resolve(
    car: Car,
    events: SimEvent[],
    fromX = car.x,
    fromY = car.y,
    fromHeading = car.heading,
  ): void {
    const r = car.spec.width / 2 - 0.05;
    const reach = car.spec.length / 2 - r;
    for (const along of [-reach, 0, reach]) {
      const fx = fromX + Math.cos(fromHeading) * along;
      const fy = fromY + Math.sin(fromHeading) * along;
      this.resolveCircle(car, along, r, fx, fy, events);
    }
  }

  private resolveCircle(
    car: Car,
    along: number,
    r: number,
    fx: number,
    fy: number,
    events: SimEvent[],
  ): void {
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const px = car.x + ca * along;
    const py = car.y + sa * along;
    // every cell the circle touched on its way from the start of the tick
    const cx0 = Math.floor((Math.min(px, fx) - r) / CELL);
    const cx1 = Math.floor((Math.max(px, fx) + r) / CELL);
    const cy0 = Math.floor((Math.min(py, fy) - r) / CELL);
    const cy1 = Math.floor((Math.max(py, fy) + r) / CELL);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(WallCollider.key(cx, cy));
        if (!list) continue;
        for (const s of list)
          this.hit(car, s, car.x + ca * along, car.y + sa * along, fx, fy, along, r, events);
      }
  }

  private hit(
    car: Car,
    s: WallSegment,
    px: number,
    py: number,
    fx: number,
    fy: number,
    along: number,
    r: number,
    events: SimEvent[],
  ): void {
    // signed distance in front of the wall's line, now and at the start of the tick
    const dist = (px - s.ax) * s.nx + (py - s.ay) * s.ny;
    if (dist >= r) return;
    const from = (fx - s.ax) * s.nx + (fy - s.ay) * s.ny;
    // a circle that started behind this wall belongs to whatever lies behind it
    if (from < 0) return;
    const ex = s.bx - s.ax;
    const ey = s.by - s.ay;
    // where the circle meets the wall: itself while its centre is in front, else where its path crossed
    let mx = px;
    let my = py;
    if (dist < 0) {
      const k = from / (from - dist);
      mx = fx + (px - fx) * k;
      my = fy + (py - fy) * k;
    }
    const t = clamp(((mx - s.ax) * ex + (my - s.ay) * ey) / (ex * ex + ey * ey), 0, 1);
    const qx = s.ax + ex * t;
    const qy = s.ay + ey * t;
    if (Math.hypot(mx - qx, my - qy) > END_REACH) return;
    // a centre that got behind the wall is pushed back to the front
    const pen = r - dist;
    car.x += s.nx * pen;
    car.y += s.ny * pen;
    const vn = car.vx * s.nx + car.vy * s.ny;
    if (vn >= 0) return;
    const tx = -s.ny;
    const ty = s.nx;
    const vt = car.vx * tx + car.vy * ty;
    const impact = -vn;
    // light scrapes keep nearly all their speed, hard hits lose more
    const keep = SLIDE_KEEP - clamp(impact / 60, 0, 0.35);
    car.vx = tx * vt * keep - s.nx * vn * BOUNCE;
    car.vy = ty * vt * keep - s.ny * vn * BOUNCE;
    // a blow in front of the centre turns the nose away from the wall, one behind it turns the tail away
    const cross = Math.cos(car.heading) * s.ny - Math.sin(car.heading) * s.nx;
    car.yawRate += clamp(cross * impact * 0.09 * (along === 0 ? 0.5 : Math.sign(along)), -2.5, 2.5);
    if (impact > MIN_REPORTED_IMPACT && car.hitCooldown <= 0) {
      car.hitCooldown = 0.12;
      events.push({
        type: 'wallHit',
        carId: car.id,
        x: qx,
        y: qy,
        nx: s.nx,
        ny: s.ny,
        impact,
        slide: Math.abs(vt),
      });
    }
  }

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }
}
