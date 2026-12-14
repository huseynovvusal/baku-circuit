import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { CarFxState } from './CarFxState';
import { CRUMBS, GRIT } from './palette';
import type { ParticleEmitter } from './ParticleEmitter';
import { carry, owed } from './rate';
import { Wheel, type WheelLayout } from './WheelLayout';

/** Lets a sideways or spinning tyre show before it smokes: marks come first, smoke later. */
const SLIDE_SMOKE_FROM = 0.3;
const SPIN_SMOKE_FROM = 0.4;
const LOCK_SMOKE_FROM = 0.45;
/** The lap-distance provider needed to find the dirty edges of the road. */
export interface TrackWidth {
  widthAt(lapDistance: number): number;
}

/**
 * Smoke and crumbs from the tyres: sliding, spinning up off the line, locking under braking, and the grit a
 * wheel throws up when it runs along the dirty edge of the road.
 */
export class TyreSmoke {
  constructor(
    private readonly emit: ParticleEmitter,
    private readonly layout: WheelLayout,
    private readonly track: TrackWidth | null,
  ) {}

  update(car: Car, st: CarFxState, dt: number): void {
    const t = st.tyres;
    this.slide(car, st, t.slide, dt);
    this.spin(car, st, t.spin, dt);
    this.lock(car, st, t.lock, dt);
    this.crumbs(car, st, Math.max(t.slide, t.spin), dt);
    this.edgeDust(car, st, dt);
  }

  private slide(car: Car, st: CarFxState, slide: number, dt: number): void {
    if (slide <= SLIDE_SMOKE_FROM) {
      st.slideSmokeDue = 0;
      return;
    }
    const rate = 10 + 50 * slide;
    const n = owed(st.slideSmokeDue, rate, dt);
    st.slideSmokeDue = carry(st.slideSmokeDue, rate, dt);
    for (let k = 0; k < n; k++) {
      // the rears do most of the smoking, the fronts join in a big slide
      const front = this.emit.chance(0.1 + 0.25 * slide);
      const right = this.emit.chance(0.5);
      const drift = this.emit.range(0.08, 0.2);
      this.puff(car, st, TyreSmoke.wheel(front, right), car.vx * drift, car.vy * drift, slide);
    }
  }

  private spin(car: Car, st: CarFxState, spin: number, dt: number): void {
    if (spin <= SPIN_SMOKE_FROM) {
      st.spinSmokeDue = 0;
      return;
    }
    const rate = 16 * spin;
    const n = owed(st.spinSmokeDue, rate, dt);
    st.spinSmokeDue = carry(st.spinSmokeDue, rate, dt);
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    for (let k = 0; k < n; k++) {
      // a spinning tyre throws its smoke backwards
      const back = this.emit.range(2, 9);
      const across = this.emit.range(-1.5, 1.5);
      this.puff(
        car,
        st,
        TyreSmoke.wheel(false, this.emit.chance(0.5)),
        car.vx * 0.1 - ca * back - sa * across,
        car.vy * 0.1 - sa * back + ca * across,
        0.2 + 0.3 * spin,
      );
    }
  }

  private lock(car: Car, st: CarFxState, lock: number, dt: number): void {
    const locked = lock > LOCK_SMOKE_FROM;
    st.lockHeat = clamp(st.lockHeat + (locked ? 3.5 : -6) * dt, 0, 1);
    if (!locked || st.lockHeat < 0.5) {
      st.lockSmokeDue = 0;
      return;
    }
    // faster means more road per second to leave smoke over
    const rate = 45 * lock * clamp(0.4 + car.speed / 40, 0.5, 1.5);
    const n = owed(st.lockSmokeDue, rate, dt);
    st.lockSmokeDue = carry(st.lockSmokeDue, rate, dt);
    const turning = Math.abs(car.steer) > 0.2;
    for (let k = 0; k < n; k++) {
      const right = turning ? car.steer > 0 : this.emit.chance(0.5);
      const drift = this.emit.range(0.05, 0.14);
      this.puff(
        car,
        st,
        TyreSmoke.wheel(true, right),
        car.vx * drift,
        car.vy * drift,
        0.15 + 0.3 * lock,
      );
    }
  }

  /** Bits of rubber flung off a tyre that is sliding or spinning. */
  private crumbs(car: Car, st: CarFxState, amount: number, dt: number): void {
    if (amount <= 0.45) {
      st.crumbsDue = 0;
      return;
    }
    const rate = 16 * amount;
    const n = owed(st.crumbsDue, rate, dt);
    st.crumbsDue = carry(st.crumbsDue, rate, dt);
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    for (let k = 0; k < n; k++) {
      const wheel = TyreSmoke.wheel(false, this.emit.chance(0.5));
      const back = this.emit.range(1.5, 6);
      const f = this.emit.range(0, 1);
      this.emit.dust(
        this.layout.worldX(wheel, car.x, car.heading) - st.moveX * f,
        this.layout.worldY(wheel, car.y, car.heading) - st.moveY * f,
        car.vx * 0.5 - ca * back,
        car.vy * 0.5 - sa * back,
        CRUMBS,
      );
    }
  }

  /** Off the racing line, close to the barriers, the road is covered in marbles and dust. */
  private edgeDust(car: Car, st: CarFxState, dt: number): void {
    const speed = car.speed;
    const edge = this.track
      ? Math.abs(car.trackOffset) - (this.track.widthAt(car.lapDistance) / 2 - 1.7)
      : -1;
    if (edge <= 0 || speed < 18) {
      st.edgeDustDue = 0;
      return;
    }
    const rate = 45 * clamp(speed / 60, 0.3, 1);
    const n = owed(st.edgeDustDue, rate, dt);
    st.edgeDustDue = carry(st.edgeDustDue, rate, dt);
    const right = car.trackOffset > 0;
    for (let k = 0; k < n; k++) {
      const wheel = TyreSmoke.wheel(this.emit.chance(0.4), right);
      const f = this.emit.range(0, 1);
      const drift = this.emit.range(0.75, 1);
      this.emit.dust(
        this.layout.worldX(wheel, car.x, car.heading) - st.moveX * f,
        this.layout.worldY(wheel, car.y, car.heading) - st.moveY * f,
        car.vx * drift,
        car.vy * drift,
        GRIT,
      );
    }
  }

  /** A puff at a wheel, somewhere along the stretch the wheel covered since the last update. */
  private puff(
    car: Car,
    st: CarFxState,
    wheel: Wheel,
    vx: number,
    vy: number,
    strength: number,
  ): void {
    const f = this.emit.range(0, 1);
    this.emit.tyreSmoke(
      this.layout.worldX(wheel, car.x, car.heading) - st.moveX * f,
      this.layout.worldY(wheel, car.y, car.heading) - st.moveY * f,
      vx,
      vy,
      strength,
    );
  }

  private static wheel(front: boolean, right: boolean): Wheel {
    if (front) return right ? Wheel.FrontRight : Wheel.FrontLeft;
    return right ? Wheel.RearRight : Wheel.RearLeft;
  }
}
