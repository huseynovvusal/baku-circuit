import { clamp } from '@/core/math';
import type { Car } from './Car';
import type { SimEvent } from './types';

/** How much of the closing speed bounces back when two cars touch. */
const RESTITUTION = 0.25;
const MIN_REPORTED_IMPACT = 1.2;

/**
 * Keeps cars from driving through each other. A car is three circles along its body, the same shape the
 * wall collider uses; touching circles are pushed apart and exchange the speed along the line between them.
 * Cars are visited in id order, so the result does not depend on anything but the state.
 */
export class CarCollider {
  resolve(cars: readonly Car[], events: SimEvent[]): void {
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      if (!a) continue;
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (!b) continue;
        const reach = (a.spec.length + b.spec.length) / 2 + 0.5;
        if (Math.abs(a.x - b.x) > reach || Math.abs(a.y - b.y) > reach) continue;
        this.resolvePair(a, b, events);
      }
    }
  }

  private resolvePair(a: Car, b: Car, events: SimEvent[]): void {
    const ra = a.spec.width / 2 - 0.05;
    const rb = b.spec.width / 2 - 0.05;
    const la = a.spec.length / 2 - ra;
    const lb = b.spec.length / 2 - rb;
    for (const sa of [-la, 0, la])
      for (const sb of [-lb, 0, lb]) this.resolveCircles(a, sa, ra, b, sb, rb, events);
  }

  private resolveCircles(
    a: Car,
    alongA: number,
    ra: number,
    b: Car,
    alongB: number,
    rb: number,
    events: SimEvent[],
  ): void {
    const ax = a.x + Math.cos(a.heading) * alongA;
    const ay = a.y + Math.sin(a.heading) * alongA;
    const bx = b.x + Math.cos(b.heading) * alongB;
    const by = b.y + Math.sin(b.heading) * alongB;
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    const min = ra + rb;
    if (dist >= min || dist < 1e-6) return;
    // normal from a to b
    const nx = dx / dist;
    const ny = dy / dist;
    const push = (min - dist) / 2;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing <= 0) return;
    // equal masses: each car takes half of the exchanged speed
    const dv = (closing * (1 + RESTITUTION)) / 2;
    a.vx -= nx * dv;
    a.vy -= ny * dv;
    b.vx += nx * dv;
    b.vy += ny * dv;
    // a touch off the centre turns the car, as with a wall
    a.yawRate += CarCollider.spin(a, alongA, -nx, -ny, closing);
    b.yawRate += CarCollider.spin(b, alongB, nx, ny, closing);
    if (closing > MIN_REPORTED_IMPACT && a.hitCooldown <= 0 && b.hitCooldown <= 0) {
      a.hitCooldown = b.hitCooldown = 0.15;
      events.push({
        type: 'carHit',
        carId: a.id,
        otherId: b.id,
        x: ax + nx * ra,
        y: ay + ny * ra,
        nx: -nx,
        ny: -ny,
        impact: closing,
      });
    }
  }

  /** Yaw kick for a car pushed along (px, py) at a point `along` metres ahead of its centre. */
  private static spin(car: Car, along: number, px: number, py: number, impact: number): number {
    if (along === 0) return 0;
    const cross = Math.cos(car.heading) * py - Math.sin(car.heading) * px;
    return clamp(cross * impact * 0.05 * Math.sign(along), -1.5, 1.5);
  }
}
