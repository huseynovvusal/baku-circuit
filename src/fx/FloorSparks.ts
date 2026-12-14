import { clamp } from '@/core/math';
import { hashf } from '@/core/rng';
import type { Car } from '@/sim/Car';
import type { CarFxState } from './CarFxState';
import type { ParticleEmitter } from './ParticleEmitter';
import { carry, owed } from './rate';

/** The road is checked for a bump once per stretch of this length, metres. */
const CELL = 24;
/** Share of stretches that have a bump hard enough to ground the car. */
const BUMP_SHARE = 0.07;
/** Below this speed there is not enough downforce to press the floor onto the road, m/s. */
const MIN_SPEED = 68;
/** Standing on the brakes above this speed dips the nose onto the road. */
const DIVE_SPEED = 72;

/**
 * Sparks from the skid plank under the floor. The simulation has no ride height, so bottoming is made up
 * here: bumps sit at fixed places round the lap (the same every lap, on every machine), and a car that
 * crosses one flat out, or brakes hard from top speed, drags its floor for a moment.
 */
export class FloorSparks {
  constructor(
    private readonly emit: ParticleEmitter,
    private readonly seed: number,
  ) {}

  /** Is there a bump in the stretch of road that holds this lap distance? */
  bumpAt(lapDistance: number): boolean {
    return hashf(Math.floor(lapDistance / CELL), 0, this.seed) < BUMP_SHARE;
  }

  update(car: Car, st: CarFxState, brake: number, dt: number): void {
    const speed = car.forwardSpeed;
    const cell = Math.floor(car.lapDistance / CELL);
    if (cell !== st.bumpCell) {
      st.bumpCell = cell;
      if (speed > MIN_SPEED && this.bumpAt(car.lapDistance))
        st.bottomingLeft = 0.1 + 0.16 * hashf(cell, 1, this.seed);
    }
    if (brake > 0.8 && st.lastBrake <= 0.8 && speed > DIVE_SPEED) st.bottomingLeft = 0.14;
    st.lastBrake = brake;
    if (st.bottomingLeft <= 0) {
      st.floorSparksDue = 0;
      return;
    }
    st.bottomingLeft -= dt;
    const rate = 260 * clamp((speed - 50) / 40, 0, 1);
    const n = owed(st.floorSparksDue, rate, dt);
    st.floorSparksDue = carry(st.floorSparksDue, rate, dt);
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    for (let k = 0; k < n; k++) {
      // the plank runs under the middle of the car; sparks leave it slower than the car and fan out behind
      const along = this.emit.range(-1.9, -0.2);
      const side = this.emit.range(-0.3, 0.3);
      const f = this.emit.range(0, 1);
      const keep = this.emit.range(0.45, 0.88);
      const fan = this.emit.range(-3.5, 3.5);
      this.emit.spark(
        car.x + ca * along - sa * side - st.moveX * f,
        car.y + sa * along + ca * side - st.moveY * f,
        0.04,
        car.vx * keep - sa * fan,
        car.vy * keep + ca * fan,
        this.emit.range(0.4, 3.2),
        this.emit.range(0.16, 0.42),
      );
    }
  }
}
