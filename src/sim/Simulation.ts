import type { Track } from '@/world/track';
import { Car } from './Car';
import { CarCollider } from './CarCollider';
import { CarPhysics } from './CarPhysics';
import type { CarSpec } from './CarSpec';
import { AIDS_OFF, finishAids, prepareAids, type AidSettings } from './DriverAids';
import { applyLimiter } from './PitLimiter';
import { updateSlipstream } from './Slipstream';
import { stepCarTyres, TYRES_OFF, type TyreSettings } from './Tyres';
import { NO_INPUT, type CarInput, type SimEvent } from './types';
import type { WallCollider } from './WallCollider';

/** Fixed simulation step. Rendering runs at any rate and reads the latest state. */
export const SIM_HZ = 120;
export const SIM_DT = 1 / SIM_HZ;

/**
 * The game world as pure state plus a step function: step(inputs) advances every car by one tick.
 * It knows nothing about canvases, keyboards or clocks, uses no randomness and returns what happened as
 * events. That is what multiplayer needs: every machine that feeds the same inputs gets the same race.
 */
export class Simulation {
  readonly cars: Car[] = [];
  tick = 0;
  private readonly physics = new CarPhysics();
  private readonly contacts = new CarCollider();
  /** where every car was at the start of the tick (x, y, heading), for the walls; scratch, not state */
  private from = new Float64Array(0);

  constructor(
    readonly track: Track,
    private readonly walls: WallCollider,
    /** tyre wear and temperature; off: every car has grip 1 all race */
    public tyres: TyreSettings = TYRES_OFF,
    /** 2026 driver aids (Straight Mode, battery, Overtake Mode); off: full power, normal drag */
    public aids: AidSettings = AIDS_OFF,
  ) {}

  get time(): number {
    return this.tick * SIM_DT;
  }

  /** Add a car on the track at a lap distance, `offset` metres right of the centre line. */
  addCar(spec: CarSpec, lapDistance: number, offset = 0): Car {
    const car = new Car(this.cars.length, spec);
    const [x, y] = this.track.pointBeside(lapDistance, offset);
    car.place(x, y, this.track.headingAt(lapDistance));
    this.updateTrackPosition(car, true);
    this.cars.push(car);
    return car;
  }

  /** Advance one tick. inputs[i] drives cars[i]; a missing input means hands off. */
  step(inputs: readonly CarInput[]): SimEvent[] {
    const events: SimEvent[] = [];
    // the wake each car sits in, from where every car is before anyone moves
    updateSlipstream(this.cars);
    const tyres = this.tyres;
    const aids = this.aids;
    const start = this.time;
    if (this.from.length < this.cars.length * 3) this.from = new Float64Array(this.cars.length * 3);
    const from = this.from;
    this.cars.forEach((car, i) => {
      from[i * 3] = car.x;
      from[i * 3 + 1] = car.y;
      from[i * 3 + 2] = car.heading;
    });
    for (const car of this.cars) {
      // the pit limiter button cuts the power above the pit speed limit
      const input = applyLimiter(car, inputs[car.id] ?? NO_INPUT);
      // the tyres' grip from the end of the last tick is the surface grip of this one
      const grip = tyres.enabled ? car.tyres.grip : 1;
      // battery, flaps and Overtake Mode set this tick's power and drag
      if (aids.enabled) prepareAids(car, input, aids, grip, this.track.length, SIM_DT);
      this.physics.step(car, input, grip, SIM_DT);
    }
    this.contacts.resolve(this.cars, events);
    let k = 0;
    for (const car of this.cars) {
      // walls last: whatever the cars did to each other, nobody ends a tick inside a barrier
      this.walls.resolve(car, events, from[k], from[k + 1], from[k + 2]);
      k += 3;
      this.updateTrackPosition(car, false);
      if (tyres.enabled) stepCarTyres(car, tyres, SIM_DT);
    }
    if (aids.enabled) finishAids(this.cars, aids, this.track.length, start, SIM_DT);
    this.tick++;
    return events;
  }

  private updateTrackPosition(car: Car, search: boolean): void {
    const p = this.track.locate(car.x, car.y, search ? undefined : car.trackIndex);
    car.lapDistance = p.d;
    car.trackIndex = p.index;
    car.trackOffset = p.offset;
  }
}
