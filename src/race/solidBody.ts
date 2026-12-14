import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';

/** How much of the closing speed bounces back off the body. */
const RESTITUTION = 0.25;

/**
 * Keeps a car out of a body that moves on its own path and is not pushed back (the safety car): the same
 * three circles along each body as the simulation's car contacts, but the car takes all of the push and the
 * exchanged speed. Pure in the two states. Returns the hardest closing speed, m/s (0: no touch).
 */
export function pushOutOf(car: Car, body: Car): number {
  const reach = (car.spec.length + body.spec.length) / 2 + 0.5;
  if (Math.abs(car.x - body.x) > reach || Math.abs(car.y - body.y) > reach) return 0;
  const rc = car.spec.width / 2 - 0.05;
  const rb = body.spec.width / 2 - 0.05;
  const lc = car.spec.length / 2 - rc;
  const lb = body.spec.length / 2 - rb;
  let worst = 0;
  for (const sc of [-lc, 0, lc])
    for (const sb of [-lb, 0, lb]) worst = Math.max(worst, pushCircle(car, sc, rc, body, sb, rb));
  return worst;
}

function pushCircle(
  car: Car,
  alongC: number,
  rc: number,
  body: Car,
  alongB: number,
  rb: number,
): number {
  const cx = car.x + Math.cos(car.heading) * alongC;
  const cy = car.y + Math.sin(car.heading) * alongC;
  const bx = body.x + Math.cos(body.heading) * alongB;
  const by = body.y + Math.sin(body.heading) * alongB;
  const dx = cx - bx;
  const dy = cy - by;
  const dist = Math.hypot(dx, dy);
  const min = rc + rb;
  if (dist >= min || dist < 1e-6) return 0;
  // normal from the body to the car
  const nx = dx / dist;
  const ny = dy / dist;
  car.x += nx * (min - dist);
  car.y += ny * (min - dist);
  const closing = (body.vx - car.vx) * nx + (body.vy - car.vy) * ny;
  if (closing <= 0) return 0;
  const dv = closing * (1 + RESTITUTION);
  car.vx += nx * dv;
  car.vy += ny * dv;
  // a touch off the centre turns the car
  if (alongC !== 0) {
    const cross = Math.cos(car.heading) * ny - Math.sin(car.heading) * nx;
    car.yawRate += clamp(cross * closing * 0.05 * Math.sign(alongC), -1.5, 1.5);
  }
  return closing;
}
