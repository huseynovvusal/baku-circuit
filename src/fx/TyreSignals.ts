import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';

/** What the tyres are doing, each 0 (nothing to see) to 1 (as bad as it gets). */
export interface TyreSignals {
  /** the car is travelling sideways faster than its tyres can hold */
  slide: number;
  /** front wheels locked under braking */
  lock: number;
  /** rear wheels spinning under power */
  spin: number;
}

export const QUIET_TYRES: Readonly<TyreSignals> = { slide: 0, lock: 0, spin: 0 };

/** Sideways speed (m/s) where a slide starts to show, and where it is a full one. */
const SLIDE_FROM = 2.6;
const SLIDE_FULL = 8;
/** Above this speed the downforce keeps even a fully braked wheel turning. */
const LOCK_BELOW = 62;
const LOCK_FULL_AT = 34;
const LOCK_PEDAL = 0.8;
/** Wheelspin needs most of the throttle and dies out as the car gathers speed. */
const SPIN_THROTTLE = 0.6;
const SPIN_FULL_AT = 6;
const SPIN_GONE_AT = 21;

/**
 * Reads tyre behaviour off the car state. The simulation has no wheel model, so lock-up and wheelspin are
 * inferred: a wheel locks when the pedal is hard down at a speed where there is little downforce, or when
 * braking with a lot of steering; the rears spin under heavy throttle at low speed.
 * Pure: same car and input, same answer.
 */
export function readTyres(car: Car, input: CarInput, out: TyreSignals): TyreSignals {
  const vf = car.forwardSpeed;
  const vl = Math.abs(car.sideSpeed);
  const speed = Math.hypot(vf, vl);
  out.slide =
    speed > 5 ? car.slide * clamp((vl - SLIDE_FROM) / (SLIDE_FULL - SLIDE_FROM), 0, 1) : 0;

  const pedal = clamp(input.brake, 0, 1) * car.brakeBite;
  out.lock = 0;
  if (vf > 4 && pedal > 0) {
    const lowSpeed = clamp((LOCK_BELOW - vf) / (LOCK_BELOW - LOCK_FULL_AT), 0, 1);
    const straight = clamp((pedal - LOCK_PEDAL) / (1 - LOCK_PEDAL), 0, 1) * lowSpeed;
    // trail braking: the unloaded inside front gives up first
    const turning = clamp(Math.abs(car.steer) * 1.6, 0, 1);
    const trail = clamp((pedal - 0.5) / 0.4, 0, 1) * turning * clamp((vf - 10) / 15, 0, 1);
    out.lock = Math.max(straight, trail * 0.8);
  }

  const throttle = clamp(input.throttle, 0, 1);
  out.spin =
    vf > -0.5
      ? clamp((throttle - SPIN_THROTTLE) / (1 - SPIN_THROTTLE), 0, 1) *
        clamp((SPIN_GONE_AT - vf) / (SPIN_GONE_AT - SPIN_FULL_AT), 0, 1)
      : 0;
  return out;
}
