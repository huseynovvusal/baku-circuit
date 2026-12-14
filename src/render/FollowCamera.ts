import { angDiff, clamp, sign } from '@/core/math';
import { PX_PER_M } from '@/core/units';
import type { Car } from '@/sim/Car';
import type { Track } from '@/world/track';
import { SQUASH } from './projection';

/**
 * Chase camera. It turns with the run of the road ahead, not with the steering wheel: small bends leave it
 * alone and a real corner swings it round. Maps world metres to game pixels.
 */
export class FollowCamera {
  /** what the camera looks at, world metres */
  x = 0;
  y = 0;
  /** world direction that points up the screen, radians */
  angle = -Math.PI / 2;
  /** 0..1, decays; set by impacts */
  shake = 0;
  private lookX = 0;
  private lookY = 0;
  // world metres -> pixels: sx = a*x + c*y + e, sy = b*x + d*y + f
  private a = 1;
  private b = 0;
  private c = 0;
  private d = 1;
  private e = 0;
  private f = 0;
  /** rotation applied to world angles to get screen angles */
  phi = 0;
  /** fractions of a pixel left over after rounding, for smooth scrolling */
  subX = 0;
  subY = 0;

  follow(car: Car, track: Track, dt: number, snap = false): void {
    const v = car.speed;
    const moving = v > 5 && car.forwardSpeed > 0;
    let target = this.angle;
    let rate = 1.5;
    if (moving || snap) {
      // mean direction of the road over the next stretch, longer at speed
      const span = Math.max(40, v * 1.3);
      let sx = 0;
      let sy = 0;
      for (let s = 8; s <= span; s += 8) {
        const h = track.headingAt(car.lapDistance + s);
        sx += Math.cos(h);
        sy += Math.sin(h);
      }
      target = Math.atan2(sy, sx);
      rate = 1.3 + clamp(v / 60, 0, 0.9);
    }
    const dead = 0.2;
    let err = angDiff(target, this.angle);
    if (snap) this.angle = target;
    else {
      err = sign(err) * Math.max(0, Math.abs(err) - dead);
      this.angle += clamp(err * Math.min(1, dt * rate), -1.5 * dt, 1.5 * dt);
    }
    // look ahead of the car, more at speed
    const k = snap ? 1 : Math.min(1, dt * 2.2);
    this.lookX += (car.vx * 0.24 - this.lookX) * k;
    this.lookY += (car.vy * 0.24 - this.lookY) * k;
    this.x = car.x + this.lookX;
    this.y = car.y + this.lookY;
    this.shake = Math.max(0, this.shake - dt * 3.2);
  }

  /** Free placement, for photo views. */
  lookAt(x: number, y: number, angle: number): void {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.lookX = this.lookY = 0;
  }

  /**
   * Recompute the matrix for a screen of the given size. (anchorX, anchorY) is where the looked-at point lands.
   * Everything is drawn on whole pixels; the leftover fraction is kept in subX/subY so the canvas can slide.
   */
  update(anchorX: number, anchorY: number, jitterX = 0, jitterY = 0): void {
    this.phi = -Math.PI / 2 - this.angle;
    const cs = Math.cos(this.phi);
    const sn = Math.sin(this.phi);
    this.a = cs * PX_PER_M;
    this.c = -sn * PX_PER_M;
    this.b = sn * SQUASH * PX_PER_M;
    this.d = cs * SQUASH * PX_PER_M;
    const e = anchorX + jitterX - (this.a * this.x + this.c * this.y);
    const f = anchorY + jitterY - (this.b * this.x + this.d * this.y);
    this.e = Math.round(e);
    this.f = Math.round(f);
    this.subX = e - this.e;
    this.subY = f - this.f;
  }

  screenX(wx: number, wy: number): number {
    return this.a * wx + this.c * wy + this.e;
  }

  screenY(wx: number, wy: number): number {
    return this.b * wx + this.d * wy + this.f;
  }

  /** Screen position back to world metres (ground level). */
  toWorld(sx: number, sy: number): [number, number] {
    const det = this.a * this.d - this.b * this.c;
    const px = sx - this.e;
    const py = sy - this.f;
    return [(this.d * px - this.c * py) / det, (-this.b * px + this.a * py) / det];
  }

  /** Canvas transform for drawing things laid out in world pixels (metres * PX_PER_M) on the ground. */
  applyGroundTransform(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(
      this.a / PX_PER_M,
      this.b / PX_PER_M,
      this.c / PX_PER_M,
      this.d / PX_PER_M,
      this.e,
      this.f,
    );
  }
}
