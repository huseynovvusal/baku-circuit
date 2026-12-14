import { clamp } from '@/core/math';
import type { Car } from './Car';
import type { CarInput } from './types';

/** Pit lane speed limit, m/s (80 km/h). */
export const PIT_SPEED_LIMIT = 80 / 3.6;
/** The limiter holds the car this far under the limit, m/s, and fades the power out over this band. */
const LIMITER_MARGIN = 0.25;
const LIMITER_BAND = 0.6;

/**
 * The pit limiter of a real car: with the button on the engine gives no power above the pit speed limit
 * (it does not brake: a car that arrives faster must brake itself). Pure: the same car and input, the same
 * result. Returns the input itself when nothing changes.
 */
export function applyLimiter(car: Car, input: CarInput): CarInput {
  if (input.limiter !== true || input.throttle <= 0) return input;
  const top = PIT_SPEED_LIMIT - LIMITER_MARGIN;
  const share = clamp((top - car.forwardSpeed) / LIMITER_BAND, 0, 1);
  if (share >= 1) return input;
  return { ...input, throttle: input.throttle * share };
}
