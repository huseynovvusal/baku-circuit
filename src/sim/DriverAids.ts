import type { Track } from '@/world/track';
import type { Car } from './Car';
import { CarPhysics } from './CarPhysics';
import {
  bookEnergy,
  EnergyState,
  ersAvailable,
  ersDraw,
  harvestPower,
  massOf,
  newLap,
  OVERTAKE_ENERGY,
  powerFactorFor,
} from './Energy';
import {
  activate,
  crossing,
  judgeDetection,
  OvertakeState,
  type DetectionCrossing,
} from './OvertakeMode';
import {
  findStraightZones,
  flapDragFactor,
  FlapState,
  inAnyZone,
  stepFlaps,
  type AeroZone,
} from './StraightMode';
import type { CarInput } from './types';

/**
 * The 2026 driver aids together: Straight Mode (Straight Mode zones, flaps), the battery and Overtake Mode.
 * Stepped by the Simulation inside the tick: `prepareAids` before a car's physics sets its power and drag
 * factors and books the tick's energy, `finishAids` after everyone has moved handles the lines (detection,
 * activation, start/finish). Everything comes from car state and inputs: deterministic and lockstep.
 */

/** Lap metres of the Overtake Mode lines. */
export interface OvertakeLines {
  readonly detection: number;
  readonly activation: number;
}

export interface AidSettings {
  /** off: every car runs at full power with normal drag (the pre-2026 car), nothing is booked */
  readonly enabled: boolean;
  readonly zones: readonly AeroZone[];
  readonly lines: OvertakeLines;
  /**
   * Overtake Mode may be earned and used. Race control switches it off where the rules do (sessions,
   * neutralisations); a grant that exists stays, but cannot be used while this is off.
   */
  overtake: boolean;
  /** Straight Mode may open (race control may switch it off, e.g. under yellow flags) */
  straight: boolean;
}

export const AIDS_OFF: AidSettings = {
  enabled: false,
  zones: [],
  lines: { detection: 0, activation: 0 },
  overtake: false,
  straight: false,
};

/** The aids for a track: Straight Mode zones from its curvature, Overtake Mode at the given lines. */
export function aidsFor(track: Track, lines: OvertakeLines, overtake = true): AidSettings {
  return { enabled: true, zones: findStraightZones(track), lines, overtake, straight: true };
}

/** All aid state of one car. */
export class AidState {
  readonly energy = new EnergyState();
  readonly flaps = new FlapState();
  readonly overtake = new OvertakeState();
  /** lap distance at the start of the tick, for the line crossings */
  prevDistance = 0;

  reset(): void {
    this.energy.reset();
    this.flaps.open = false;
    this.flaps.flap = 0;
    this.overtake.reset();
  }
}

/**
 * Before the car's physics this tick: flaps, Overtake use, the MGU-K limit (sets `car.powerFactor`), the drag
 * factor (`car.dragFactor`), and the tick's deployment and recovery booked against the battery.
 */
export function prepareAids(
  car: Car,
  input: CarInput,
  settings: AidSettings,
  surfaceGrip: number,
  length: number,
  dt: number,
): void {
  const a = car.aids;
  a.prevDistance = car.lapDistance;
  const speed = Math.abs(car.forwardSpeed);
  const zone = settings.straight && inAnyZone(settings.zones, car.lapDistance);
  stepFlaps(a.flaps, zone, input, car.steer, dt);
  car.dragFactor = flapDragFactor(a.flaps.flap);

  const ot = a.overtake;
  ot.active = settings.overtake && input.overtake === true && ot.phase === 'ready' && ot.energy > 0;
  const extra = ot.active ? ot.energy : 0;
  const e = a.energy;
  e.ersLimit = ersAvailable(e, speed, ot.active, extra);
  car.powerFactor = powerFactorFor(e.ersLimit);

  const mass = massOf(car.spec.powerToWeight);
  const traction = CarPhysics.gripAt(car, speed, car.spec.gripTraction) * surfaceGrip;
  const draw =
    input.throttle > 0 ? ersDraw(input.throttle, traction * mass * speed, e.ersLimit) : 0;
  const harvest = harvestPower(input.throttle, input.brake, speed);
  ot.energy -= bookEnergy(e, draw, harvest, dt, extra, car.lapDistance / length);
}

/**
 * After every car has moved this tick: detection and activation lines for Overtake Mode, and the start/finish
 * line for the lap's recovery count. `time` is the simulation time at the start of the tick.
 */
export function finishAids(
  cars: readonly Car[],
  settings: AidSettings,
  length: number,
  time: number,
  dt: number,
): void {
  const { detection, activation } = settings.lines;
  const crossings: DetectionCrossing[] = [];
  for (const car of cars) {
    const at = crossing(car.aids.prevDistance, car.lapDistance, detection, length);
    if (at !== null) crossings.push({ state: car.aids.overtake, id: car.id, time: time + at * dt });
  }
  if (crossings.length > 0)
    judgeDetection(
      cars.map((c) => c.aids.overtake),
      crossings,
      settings.overtake,
    );
  for (const car of cars) {
    const a = car.aids;
    if (crossing(a.prevDistance, car.lapDistance, activation, length) !== null)
      activate(a.overtake, OVERTAKE_ENERGY);
    if (crossing(a.prevDistance, car.lapDistance, 0, length) !== null)
      newLap(a.energy, a.overtake.phase !== 'none');
  }
}
