import { clamp } from '@/core/math';
import type { WallSegment } from '@/world/TrackWalls';
import type { Car } from './Car';
import type { SimEvent } from './types';

const CELL = 8;
/** How much speed along the wall survives a hit, and how much bounces back. */
const SLIDE_KEEP = 0.9;
const BOUNCE = 0.2;
const MIN_REPORTED_IMPACT = 1.5;
/**
 * A wall only claims a car whose centre is at most this far behind it, metres. Deep enough for the fastest
 * car to be caught after one step into the wall (94 m/s for 1/120 s is 0.8 m), shallow enough that a car
 * running along the front of a wall that stands back to back with another one (about 1.5 m apart where two
 * parts of the lap pass each other) is not taken for being behind the other wall and pushed through it.
 */
export const WALL_BACK_REACH = 1.2;

/**
 * Keeps cars inside the barriers. Wall segments sit in a uniform grid; a car is three circles along its body.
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

  /** Push the car out of any wall it touches and take the speed into the wall away. */
  resolve(car: Car, events: SimEvent[]): void {
    const r = car.spec.width / 2 - 0.05;
    const reach = car.spec.length / 2 - r;
    for (const along of [-reach, 0, reach]) this.resolveCircle(car, along, r, events);
  }

  private resolveCircle(car: Car, along: number, r: number, events: SimEvent[]): void {
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const px = car.x + ca * along;
    const py = car.y + sa * along;
    const cx0 = Math.floor((px - r) / CELL);
    const cx1 = Math.floor((px + r) / CELL);
    const cy0 = Math.floor((py - r) / CELL);
    const cy1 = Math.floor((py + r) / CELL);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const list = this.cells.get(WallCollider.key(cx, cy));
        if (!list) continue;
        for (const s of list)
          this.hit(car, s, car.x + ca * along, car.y + sa * along, along, r, events);
      }
  }

  private hit(
    car: Car,
    s: WallSegment,
    px: number,
    py: number,
    along: number,
    r: number,
    events: SimEvent[],
  ): void {
    const ex = s.bx - s.ax;
    const ey = s.by - s.ay;
    const t = clamp(((px - s.ax) * ex + (py - s.ay) * ey) / (ex * ex + ey * ey), 0, 1);
    const qx = s.ax + ex * t;
    const qy = s.ay + ey * t;
    // signed distance in front of the wall; a centre that got behind the wall is pushed back to the front
    const dist = (px - qx) * s.nx + (py - qy) * s.ny;
    if (dist >= r || dist < -WALL_BACK_REACH || Math.hypot(px - qx, py - qy) > 3) return;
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
