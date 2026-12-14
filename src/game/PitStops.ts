import { PitDriver, type PitRun } from '@/ai/PitDriver';
import { PittingDriver, type LapSource } from '@/ai/PittingDriver';
import type { SpeedProfile } from '@/ai/SpeedProfile';
import type { Driver } from '@/drivers/Driver';
import { PitControl, type PitEvent, type PitRace } from '@/race/PitControl';
import type { PitStrategy } from '@/race/PitTypes';
import type { RaceEvent } from '@/race/RaceControl';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';

/** The player's car is parked by the pit driver from this far before its stop, metres. */
const PARK_ASSIST = 60;
/** After its stop the player's car is driven out until this far past the box, metres. */
const DRIVE_OUT = 20;

export interface PitStopsOptions {
  readonly lane: PitLane;
  readonly track: Track;
  readonly profile: SpeedProfile;
  readonly cars: readonly Car[];
  readonly dt: number;
  readonly race: (PitRace & LapSource) | null;
  readonly strategy: PitStrategy | null;
  /** the car a person drives (null in demo mode): it gets the auto-limiter, braking assist and auto-park */
  readonly human: number | null;
  /** the person's pit buttons */
  readonly buttons?: { pit: boolean; limiter: boolean } | null;
}

/**
 * Pit stops in the game: the pit lane rules (PitControl), the computer cars' pit wall (PittingDriver), the
 * player's buttons and auto-park. Everything that changes a car's input is lockstep (pit state and car state
 * only); the buttons are the player's input like the pedals.
 */
export class PitStops {
  readonly control: PitControl;
  readonly driver: PitDriver;
  private readonly queue: PitEvent[] = [];

  constructor(private readonly o: PitStopsOptions) {
    this.control = new PitControl(
      {
        lane: o.lane,
        dt: o.dt,
        race: o.race,
        strategy: o.strategy,
        assisted: o.human === null ? [] : [o.human],
      },
      o.cars,
    );
    this.driver = new PitDriver(o.lane, o.profile, o.cars);
  }

  /** A computer car's driver with a pit wall (or a demo car with a strategy). */
  wrap(base: Driver): Driver {
    const o = this.o;
    const laps: LapSource = o.race ?? { lapsDone: () => 0, raceLaps: 0 };
    return new PittingDriver(base, this.driver, this.control, o.lane, o.track, o.strategy, laps);
  }

  /** The pit rules on a car's input: the player's buttons and auto-park, the box hold and the assists. */
  input(car: Car, input: CarInput): CarInput {
    const o = this.o;
    let wanted = input;
    if (car.id === o.human) {
      const b = o.buttons;
      if (b) wanted = { ...input, pit: b.pit, limiter: b.limiter || input.limiter === true };
      const run = this.autoRun(car);
      if (run) wanted = { ...this.driver.control(car, run), pit: wanted.pit === true };
    }
    return this.control.filter(car, wanted);
  }

  /** After each simulation step. */
  afterStep(
    cars: readonly Car[],
    inputs: readonly (CarInput | undefined)[],
    tick: number,
    raceEvents: readonly RaceEvent[],
  ): void {
    for (const e of this.control.step(cars, inputs, tick, raceEvents)) {
      // the stop is under way: the player's request is answered
      if (e.type === 'pitStop' && e.carId === this.o.human && this.o.buttons)
        this.o.buttons.pit = false;
      this.queue.push(e);
    }
  }

  /** Pit events since the last call (graphics and sound read them once a frame). */
  drain(): PitEvent[] {
    return this.queue.splice(0);
  }

  /** The player's car is taken over near its box, held there, and driven back to the fast lane. */
  private autoRun(car: Car): PitRun | null {
    const c = this.control;
    const pos = c.positionOf(car.id);
    if (!pos) return null;
    const box = this.o.lane.boxOf(car.id).s;
    if (c.phaseOf(car.id) === 'box') return { stopAt: box, leftFrom: null };
    if (c.stoppedThisVisit(car.id))
      return pos.s < box + DRIVE_OUT ? { stopAt: null, leftFrom: box } : null;
    const target = c.stopTarget(car.id);
    if (target === null || pos.s < target - PARK_ASSIST) return null;
    return { stopAt: target, leftFrom: null };
  }
}
