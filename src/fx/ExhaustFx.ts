import { gearFor } from '@/audio/gearbox';
import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { CarFxState } from './CarFxState';
import type { ParticleEmitter } from './ParticleEmitter';
import { carry, owed } from './rate';
import { Wheel, type WheelLayout } from './WheelLayout';

/** The exhaust exit under the rear wing: metres behind the car's centre, and its height. */
const EXHAUST_BACK = 2.16;
const EXHAUST_Z = 0.47;
/** Lifting off above this speed, or changing down under braking, may make the exhaust pop. */
const POP_SPEED = 25;
const LIFT_CHANCE = 0.7;
const DOWNSHIFT_CHANCE = 0.55;
const FLAMES_PER_S = 110;
/** A very hard stop throws dark dust off the brakes. */
const DUST_PEDAL = 0.85;
const DUST_SPEED = 20;
const DUST_PER_S = 34;

/**
 * Exhaust and brakes: flame pops on a lift and on a downshift, and brake dust on a hard stop. (The shimmer of
 * hot air at full throttle is drawn with the car, see render/car/CarLights.) Gears are read off the speed the way the sound does it.
 */
export class ExhaustFx {
  constructor(
    private readonly emit: ParticleEmitter,
    private readonly layout: WheelLayout,
  ) {}

  update(car: Car, st: CarFxState, input: Readonly<CarInput>, dt: number): void {
    const v = car.forwardSpeed;
    const throttle = clamp(input.throttle, 0, 1);
    const gear = gearFor(v * 3.6, v < -0.5);
    if (st.seenGear && v > POP_SPEED) {
      const lifted = st.lastThrottle > 0.7 && throttle < 0.2;
      const downshift = gear < st.gear && input.brake > 0.2;
      if (lifted && this.emit.chance(LIFT_CHANCE))
        st.popLeft = Math.max(st.popLeft, this.emit.range(0.1, 0.28));
      if (downshift && this.emit.chance(DOWNSHIFT_CHANCE))
        st.popLeft = Math.max(st.popLeft, this.emit.range(0.06, 0.16));
    }
    st.seenGear = true;
    st.gear = gear;
    st.lastThrottle = throttle;
    this.flames(car, st, dt);
    this.brakeDust(car, st, clamp(input.brake, 0, 1) * car.brakeBite, dt);
  }

  private flames(car: Car, st: CarFxState, dt: number): void {
    if (st.popLeft <= 0) {
      st.flamesDue = 0;
      return;
    }
    st.popLeft -= dt;
    const n = owed(st.flamesDue, FLAMES_PER_S, dt);
    st.flamesDue = carry(st.flamesDue, FLAMES_PER_S, dt);
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    const blue = this.emit.chance(0.35);
    for (let k = 0; k < n; k++) {
      // the flame bursts out backwards, slower than the car, so it trails a little behind the exit
      const back = EXHAUST_BACK + this.emit.range(0, 0.25);
      const side = this.emit.range(-0.07, 0.07);
      const shoot = this.emit.range(3, 10);
      this.emit.flame(
        car.x - ca * back - sa * side,
        car.y - sa * back + ca * side,
        EXHAUST_Z + this.emit.range(-0.05, 0.05),
        car.vx - ca * shoot,
        car.vy - sa * shoot,
        blue,
      );
    }
  }

  private brakeDust(car: Car, st: CarFxState, pedal: number, dt: number): void {
    const v = car.forwardSpeed;
    if (pedal < DUST_PEDAL || v < DUST_SPEED) {
      st.brakeDustDue = 0;
      return;
    }
    const rate = DUST_PER_S * clamp(v / 80, 0.3, 1);
    const n = owed(st.brakeDustDue, rate, dt);
    st.brakeDustDue = carry(st.brakeDustDue, rate, dt);
    for (let k = 0; k < n; k++) {
      // the fronts do most of the braking
      const front = this.emit.chance(0.7);
      const right = this.emit.chance(0.5);
      const w = front
        ? right
          ? Wheel.FrontRight
          : Wheel.FrontLeft
        : right
          ? Wheel.RearRight
          : Wheel.RearLeft;
      const f = this.emit.range(0, 1);
      const keep = this.emit.range(0.55, 0.8);
      this.emit.brakeDust(
        this.layout.worldX(w, car.x, car.heading) - st.moveX * f,
        this.layout.worldY(w, car.y, car.heading) - st.moveY * f,
        car.vx * keep,
        car.vy * keep,
      );
    }
  }
}
