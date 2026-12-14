import type { Car } from '@/sim/Car';
import type { RaceEvent } from '@/race/RaceControl';
import type { CarInput } from '@/sim/types';

/**
 * Session rules the Game runs next to the simulation (practice and qualifying). Everything here is stepped
 * with the simulation ticks, so a fast-forward gives the same session as watching it.
 */
export interface GameRules {
  /** Extra simulation steps to run in this frame on top of the clock's (time skip); usually 0. */
  extraSteps(): number;
  /** The input of a car for the step that starts at `tick`. `drive` asks the car's own driver. */
  input(car: Car, tick: number, drive: () => CarInput | undefined): CarInput | undefined;
  /**
   * After each simulation step, with what race control announced in it (track limits delete a session lap);
   * may move cars between track and garage.
   */
  afterStep(cars: readonly Car[], tick: number, raceEvents: readonly RaceEvent[]): void;
  /** The player's car was moved: the camera should jump instead of pan (read once). */
  takeSnap(): boolean;
}
