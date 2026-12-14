import { clamp } from '@/core/math';

/** Standard gravity, m/s^2. */
export const G = 9.81;

/** A body seen from outside: velocity (m/s) and the direction its nose points (radians). */
export interface Moving {
  readonly vx: number;
  readonly vy: number;
  readonly heading: number;
}

/**
 * Acceleration of a car from the change of its velocity between two looks, smoothed. The render layer and the
 * HUD use it; the simulation knows nothing of it. World vector and car-relative parts: `longitudinal` is along
 * the nose (positive = speeding up), `lateral` to the right of the nose (positive = pushed right, i.e. a
 * right-hand bend).
 */
export class GForce {
  /** smoothed acceleration, world axes, m/s^2 */
  ax = 0;
  ay = 0;
  longitudinal = 0;
  lateral = 0;
  private vx = 0;
  private vy = 0;
  private primed = false;

  constructor(
    /** time constant of the smoothing, seconds */
    private readonly smoothing = 0.1,
    /** a single reading is never taken above this, m/s^2: a wall hit is a jolt, not a G load */
    private readonly limit = 60,
  ) {}

  /** Take a new look after `dt` seconds. A zero or negative `dt` changes nothing. */
  observe(body: Moving, dt: number): void {
    if (!this.primed) {
      this.vx = body.vx;
      this.vy = body.vy;
      this.primed = true;
      return;
    }
    if (dt <= 0) return;
    let rx = (body.vx - this.vx) / dt;
    let ry = (body.vy - this.vy) / dt;
    this.vx = body.vx;
    this.vy = body.vy;
    const m = Math.hypot(rx, ry);
    if (m > this.limit) {
      rx *= this.limit / m;
      ry *= this.limit / m;
    }
    const k = clamp(dt / (this.smoothing + dt), 0, 1);
    this.ax += (rx - this.ax) * k;
    this.ay += (ry - this.ay) * k;
    const c = Math.cos(body.heading);
    const s = Math.sin(body.heading);
    this.longitudinal = this.ax * c + this.ay * s;
    this.lateral = -this.ax * s + this.ay * c;
  }

  /** Forget the history (teleport, restart). */
  reset(): void {
    this.primed = false;
    this.ax = this.ay = this.longitudinal = this.lateral = 0;
  }
}

/**
 * The camera's weight shift: a critically damped spring that pulls the look point toward the acceleration,
 * so on screen the car moves the way a body is thrown: forward (up the screen) under braking, back on a
 * launch, to the outside in a bend. The target saturates smoothly at `reach` metres, measured at the widest
 * view. Wall hits kick the spring for a short jolt.
 */
export class Sway {
  /** offset of the look point, world metres at the widest view */
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;

  constructor(
    /** metres of offset per m/s^2 of acceleration, before saturation */
    private readonly gain = 0.11,
    /** largest offset, metres */
    private readonly reach = 2.6,
    /** spring rate, rad/s: critically damped, settles in about 4 / omega seconds */
    private readonly omega = 6,
  ) {}

  /** Where the spring is pulled for an acceleration (ax, ay), m/s^2: tanh saturation. */
  target(ax: number, ay: number): [number, number] {
    const m = Math.hypot(ax, ay);
    if (m < 1e-9) return [0, 0];
    const off = this.reach * Math.tanh((m * this.gain) / this.reach);
    return [(ax / m) * off, (ay / m) * off];
  }

  /** Advance by `dt` seconds toward the target for acceleration (ax, ay). Exact for any dt, never rings. */
  update(ax: number, ay: number, dt: number): void {
    if (dt <= 0) return;
    const [tx, ty] = this.target(ax, ay);
    [this.x, this.vx] = Sway.step(this.x - tx, this.vx, this.omega, dt, tx);
    [this.y, this.vy] = Sway.step(this.y - ty, this.vy, this.omega, dt, ty);
    // a jolt may overshoot for a moment, but the offset never leaves 1.5 x reach
    const m = Math.hypot(this.x, this.y);
    const cap = this.reach * 1.5;
    if (m > cap) {
      this.x *= cap / m;
      this.y *= cap / m;
    }
  }

  /** Kick the look point along (nx, ny) at `speed` m/s (a wall hit); capped so a crash stays readable. */
  kick(nx: number, ny: number, speed: number): void {
    const s = Math.min(speed, this.reach * this.omega);
    this.vx += nx * s;
    this.vy += ny * s;
  }

  reset(): void {
    this.x = this.y = this.vx = this.vy = 0;
  }

  /** Closed form of a critically damped spring: error e with rate v after dt, returned as [position, rate]. */
  private static step(e: number, v: number, w: number, dt: number, rest: number): [number, number] {
    const decay = Math.exp(-w * dt);
    const b = v + w * e;
    const next = (e + b * dt) * decay;
    const rate = (b - w * (e + b * dt)) * decay;
    return [rest + next, rate];
  }
}
