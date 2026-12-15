import { FormationDriver } from '@/ai/FormationDriver';
import { NeutralDriver } from '@/ai/NeutralDriver';
import type { DriverRules } from '@/ai/RaceDriver';
import type { Driver } from '@/drivers/Driver';
import { tyreCode, type Compound, type PitStrategy } from '@/race/PitTypes';
import { FORMATION_SPEED, type RaceControl, type RaceEvent } from '@/race/RaceControl';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC, type CarSpec } from '@/sim/CarSpec';
import type { AidSettings } from '@/sim/DriverAids';
import { fitTyres } from '@/sim/Tyres';
import { pushOutOf } from '@/race/solidBody';
import { startGrid } from '@/race/StartGrid';
import { SpeedProfile } from '@/ai/SpeedProfile';
import type { CarInput } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import type { PitStops } from './PitStops';

/** The safety car's id: not a simulation car, never in `sim.cars`. */
export const SAFETY_CAR_ID = 1000;
/** A road-going sports car: 4.7 x 1.95 m. Only the size matters (the drivers keep their gap by it). */
const SAFETY_CAR_SPEC: CarSpec = { ...FORMULA_SPEC, length: 4.7, width: 1.95 };
/** The pit lane's ends run beside the track for about this far, metres. */
const LANE_BESIDE = 140;
/** Lining up for a standing restart, the person drives until this close to the box, metres (then parked). */
const LINE_UP_HAND_OVER = 60;
/** A car below this speed in the pit lane under a red flag stands in the queue (or waits to join it), m/s. */
const QUEUE_STANDING = 0.5;

export interface RaceNeutralOptions {
  readonly race: RaceControl;
  readonly track: Track;
  /** the simulation's cars */
  readonly cars: readonly Car[];
  /**
   * The car list the computer drivers look at (a copy of the simulation's): the safety car is added to it
   * while it is on the track, so they follow it, keep their distance and pass it only to unlap.
   */
  readonly aware: Car[];
  readonly pits: PitStops | null;
  readonly lane: PitLane | null;
  /** the set fitted in the red-flag queue; left out: mediums */
  readonly strategy?: PitStrategy | null;
  /** seconds per simulation step */
  readonly dt: number;
  /**
   * The simulation's aids (read each step, the object may be replaced): Overtake Mode and Straight Mode are
   * switched off under the VSC, the safety car and the red flag, and back to what they were at green.
   */
  readonly aids?: () => AidSettings;
  /** the car a person drives (null or left out: none); it drives itself to its restart box only at the end */
  readonly human?: number | null;
  /** the computer drivers' speed profile (for the drive to the restart grid); left out: made when needed */
  readonly profile?: SpeedProfile;
}

/**
 * The game's side of flags and neutralisation (no DOM): the rules handed to the computer drivers, the red-flag
 * driver around every driver, the safety car as a car the drivers and the renderer can see, and the free
 * tyre change while the race is suspended. Everything here reads race control's lockstep state.
 */
export class RaceNeutral {
  /** the safety car as a car (drawn by the car layer, seen by the drivers); never stepped by the simulation */
  readonly safetyCar = new Car(SAFETY_CAR_ID, SAFETY_CAR_SPEC);
  readonly rules: DriverRules;
  /** The cars that touched the safety car in the last step and how hard, m/s (it is solid to every car). */
  readonly contacts: { carId: number; impact: number }[] = [];
  /** the drivers to the restart grid boxes, by car id, for restart number `lineUpOf` */
  private readonly lineUpDrivers = new Map<number, FormationDriver>();
  private lineUpOf = 0;
  private profile: SpeedProfile | null = null;
  /** Overtake Mode and Straight Mode as they were before the neutralisation; null at green */
  private aidsBefore: { overtake: boolean; straight: boolean } | null = null;

  constructor(private readonly o: RaceNeutralOptions) {
    const race = o.race;
    this.rules = {
      speedCap: (car) => race.flags?.speedCap(car.id, car, race.progressOf(car.id)) ?? Infinity,
      mayPass: (id) => race.flags?.mayPass(id) ?? true,
      followAir: (id) => race.flags?.followAir(id) ?? 0,
      owes: (id) => race.flags?.owes(id) ?? null,
      owedBy: (id) => race.flags?.owedBy(id) ?? null,
    };
    // the pit driver (stops, and the red flag's run into the lane) keeps its gap to the safety car where it
    // is solid (see collide): turning into the lane in front of the cars, or out of it
    if (o.pits)
      o.pits.driver.bodies = () => (o.aware.includes(this.safetyCar) ? [this.safetyCar] : []);
    this.place();
  }

  /** A driver that also obeys the red flag (into the pit lane and its queue); unchanged without a pit lane. */
  wrap(base: Driver): Driver {
    const { pits, lane } = this.o;
    const flags = this.o.race.flags;
    if (!pits || !lane || !flags) return base;
    const strategy = this.o.strategy ?? null;
    return new NeutralDriver(
      base,
      pits.driver,
      pits.control,
      lane,
      this.o.track,
      () => flags.holdAt,
      this.o.dt,
      strategy ? (car) => tyreCode(strategy.nextCompound(car.id)) : null,
      (car) => this.lineUpInput(car),
    );
  }

  /**
   * The car stands in the pit lane while the red flag holds the field there: its driver (the person's too)
   * has nothing to do until race control lets the queue go. That waits for every running car to come in, and
   * a car that was just past the lane entry when the flag came needs a whole lap at the red-flag pace, so
   * the wait can be minutes (the game runs it faster for the person, see Game).
   */
  waitingInLane(car: Car): boolean {
    const flags = this.o.race.flags;
    const pits = this.o.pits;
    if (!flags || !pits || flags.holdAt === null) return false;
    return pits.control.positionOf(car.id) !== null && car.speed < QUEUE_STANDING;
  }

  /**
   * Lining up for a red flag's standing restart: the computer cars (and the person's, near its box) are
   * driven to their boxes by a formation driver; null when the field is not lining up or the person drives.
   */
  private lineUpInput(car: Car): CarInput | null {
    const race = this.o.race;
    if (!race.liningUp) return null;
    const remaining = race.formationRemaining(car.id);
    if (remaining === null) return null;
    // (a person's car out of order in front is moved aside by the driver too, so the field can come by)
    if (
      car.id === (this.o.human ?? null) &&
      remaining > LINE_UP_HAND_OVER &&
      !race.mustYield(car.id)
    )
      return null;
    return this.lineUpDriver(car)?.control(car) ?? null;
  }

  private lineUpDriver(car: Car): FormationDriver | null {
    const race = this.o.race;
    if (this.lineUpOf !== race.restartCount) {
      this.lineUpOf = race.restartCount;
      this.lineUpDrivers.clear();
    }
    const known = this.lineUpDrivers.get(car.id);
    if (known) return known;
    const place = race.restartPlace(car.id);
    if (place === null) return null;
    const cars = this.o.cars;
    const aheadId = race.restartAhead(car.id);
    const ahead = aheadId === null ? null : (cars.find((c) => c.id === aheadId) ?? null);
    const slot = startGrid(cars.length)[place];
    this.profile ??= this.o.profile ?? new SpeedProfile(this.o.track, FORMULA_SPEC);
    const driver = new FormationDriver(
      this.o.track,
      this.profile,
      ahead,
      { offset: slot?.offset ?? 0, remaining: (c) => race.formationRemaining(c.id) },
      FORMATION_SPEED,
      car.spec,
      cars,
      (c) => race.mustYield(c.id),
    );
    this.lineUpDrivers.set(car.id, driver);
    return driver;
  }

  /**
   * After each race-control step: the safety car follows its path and pushes away a car that runs into it;
   * tyres change while the race is stopped.
   */
  afterStep(events: readonly RaceEvent[]): void {
    this.place();
    this.collide();
    this.holdAids();
    for (const e of events)
      if (e.type === 'trackState' && e.state === 'suspended')
        for (const car of this.o.cars) {
          if (this.o.race.standingOf(car.id)?.status !== 'running') continue;
          fitTyres(car.tyres, this.queueSet(car));
        }
  }

  /**
   * The set fitted in the red-flag queue: what the driver asked for (recorded with its input, so a replay
   * fits the same), else the pit wall's choice.
   */
  private queueSet(car: Car): Compound {
    return (
      this.o.pits?.control.tyreWanted(car.id) ?? this.o.strategy?.nextCompound(car.id) ?? 'medium'
    );
  }

  /**
   * The safety car is solid where the drivers see it (on the lap and the lane's ends): a car that runs into
   * it is pushed out and bounces off (the car takes it all). In the pit lane the pit drivers do not look
   * for it, so there it is not solid.
   */
  private collide(): void {
    this.contacts.length = 0;
    if (!this.o.aware.includes(this.safetyCar)) return;
    for (const car of this.o.cars) {
      const impact = pushOutOf(car, this.safetyCar);
      if (impact > 0) this.contacts.push({ carId: car.id, impact });
    }
  }

  /** Overtake Mode and Straight Mode off while the race is neutralised; what they were comes back at green. */
  private holdAids(): void {
    const aids = this.o.aids?.();
    const flags = this.o.race.flags;
    if (!aids?.enabled || !flags) return;
    const state = flags.state;
    const neutral = state !== 'green';
    if (neutral) {
      this.aidsBefore ??= { overtake: aids.overtake, straight: aids.straight };
      aids.overtake = false;
      aids.straight = false;
    } else if (this.aidsBefore) {
      aids.overtake = this.aidsBefore.overtake;
      aids.straight = this.aidsBefore.straight;
      this.aidsBefore = null;
    }
  }

  /** The safety car on the track as the drivers and the renderer see it; out of the list while it is not. */
  private place(): void {
    const flags = this.o.race.flags;
    const sc = flags?.safetyCar ?? null;
    const car = this.safetyCar;
    const aware = this.o.aware;
    const shown = sc !== null && sc.visible;
    if (sc && shown) {
      const on = flags?.safetyCarOnLap ?? { d: 0, offset: 0 };
      car.x = sc.x;
      car.y = sc.y;
      car.heading = sc.heading;
      car.vx = Math.cos(sc.heading) * sc.speed;
      car.vy = Math.sin(sc.heading) * sc.speed;
      car.forwardSpeed = sc.speed;
      car.lapDistance = on.d;
      car.trackOffset = on.offset;
    } else {
      // parked far away: off every screen
      car.x = car.y = -1e6;
      car.vx = car.vy = car.forwardSpeed = 0;
    }
    // the drivers see it on the lap and where the lane runs beside the track at either end
    const laneLength = this.o.lane?.length ?? 0;
    const onLap =
      shown &&
      (sc.place === 'track' ||
        (sc.place === 'in' && sc.s < LANE_BESIDE) ||
        (sc.place === 'out' && sc.s > laneLength - LANE_BESIDE / 2));
    const k = aware.indexOf(car);
    if (onLap && k < 0) aware.push(car);
    else if (!onLap && k >= 0) aware.splice(k, 1);
  }
}
