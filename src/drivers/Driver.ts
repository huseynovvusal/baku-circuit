import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';

/**
 * Anything that can drive a car: a keyboard, a script, an AI, later a remote player.
 * The simulation only ever sees the CarInput a driver returns.
 */
export interface Driver {
  control(car: Car): CarInput;
}
