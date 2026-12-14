import { PitDriver, type PitRun } from '@/ai/PitDriver';
import { DECIDE_BEFORE, passedPoint, PittingDriver, type LapSource } from '@/ai/PittingDriver';
import type { SpeedProfile } from '@/ai/SpeedProfile';
import type { Driver } from '@/drivers/Driver';
import { PitControl, type PitEvent, type PitRace } from '@/race/PitControl';
import type { Compound, PitStrategy } from '@/race/PitTypes';
import type { RaceEvent } from '@/race/RaceControl';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import { PIT_SPEED_LIMIT } from '@/sim/PitLimiter';
import type { PitPhase } from '@/race/PitControl';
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

/** A car's latest stop, as the graphics show it. */
export interface StopShown {
  /** seconds held in the box: penalty served plus the work */
  readonly seconds: number;
  readonly served: number;
  /** the set fitted; null for a stop-go */
  readonly compound: Compound | null;
  readonly tick: number;
}

/** Everything the pit graphics need about one car, for one frame. */
export interface PitStatus {
  readonly phase: PitPhase;
  /** the car is booked in: it stops at the next pass (the player pressed P, or the pit wall called it) */
  readonly boxing: boolean;
  /** the pit wall's call for the player: the strategy wants the car in this lap */
  readonly advised: boolean;
  /** the limiter is on (button or auto-limiter) */
  readonly limiter: boolean;
  /** between the speed lines */
  readonly limitZone: boolean;
  readonly speedKmh: number;
  readonly limitKmh: number;
  /** seconds still to stand in the box (0 elsewhere) */
  readonly holdLeft: number;
  /** the stop of this visit, or the latest one */
  readonly stop: StopShown | null;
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
  /** the latest stop of every car */
  private readonly stops = new Map<number, StopShown>();
  /** the pit wall's call for the player's car this lap, and where the call is made and dropped */
  private advice = false;
  private adviceLast: number | null = null;
  private readonly adviseAt: number;
  private readonly adviceEnd: number;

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
    const c = this.control;
    // cars in the lane or on their way in (a stop, or a penalty to serve) queue up in lane order
    const first = o.lane.lapAt[0] ?? 0;
    this.adviseAt = o.track.wrap(first - DECIDE_BEFORE);
    this.adviceEnd = o.lane.lapAt[o.lane.lapAt.length - 1] ?? first;
    this.driver = new PitDriver(
      o.lane,
      o.profile,
      o.cars,
      (id) => c.positionOf(id) !== null || c.boxing(id) || c.pendingPenalties(id).length > 0,
    );
  }

  /** A computer car's driver with a pit wall (or a demo car with a strategy). */
  wrap(base: Driver): Driver {
    const o = this.o;
    const laps: LapSource = o.race ?? { lapsDone: () => 0, raceLaps: 0 };
    return new PittingDriver(
      base,
      this.driver,
      this.control,
      o.lane,
      o.track,
      o.strategy,
      laps,
      o.dt,
    );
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
      if (e.type === 'pitStop')
        this.stops.set(e.carId, {
          seconds: e.seconds,
          served: e.served,
          compound: e.compound,
          tick: e.tick,
        });
      this.queue.push(e);
    }
    const human = this.o.human === null ? undefined : cars.find((c) => c.id === this.o.human);
    if (human) this.adviseHuman(human);
  }

  /**
   * The pit wall's call for the player: asked once a lap at the same point as the computer cars' strategy,
   * kept until the car is in the lane or past it. Only advice: the player boxes with P.
   */
  private adviseHuman(car: Car): void {
    const o = this.o;
    const last = this.adviceLast;
    this.adviceLast = car.lapDistance;
    if (last === null) return;
    const L = o.track.length;
    if (
      this.control.phaseOf(car.id) !== 'track' ||
      passedPoint(last, car.lapDistance, this.adviceEnd, L)
    )
      this.advice = false;
    if (!o.strategy || !o.race || !passedPoint(last, car.lapDistance, this.adviseAt, L)) return;
    const done = o.race.lapsDone(car.id);
    this.advice = o.strategy.wantsPit(car.id, done, {
      lapsDone: done,
      raceLaps: o.race.raceLaps,
      stops: this.control.stopsOf(car.id),
    });
  }

  /** What the pit graphics show for a car this frame; `input` is what drove it in the latest step. */
  statusOf(car: Car, input: CarInput | undefined, tick: number): PitStatus {
    const c = this.control;
    const id = car.id;
    const phase = c.phaseOf(id);
    const pos = c.positionOf(id);
    return {
      phase,
      boxing: c.boxing(id),
      advised: id === this.o.human && this.advice,
      limiter: input?.limiter === true,
      limitZone: pos !== null && this.o.lane.inLimitZone(pos.s),
      speedKmh: Math.abs(car.forwardSpeed) * 3.6,
      limitKmh: Math.round(PIT_SPEED_LIMIT * 3.6),
      holdLeft: c.holdLeft(id, tick),
      stop: this.stops.get(id) ?? null,
    };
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
