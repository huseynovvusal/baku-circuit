import type { Rgb } from '@/core/color';
import { mulberry32 } from '@/core/rng';
import type { FollowCamera } from '@/render/FollowCamera';
import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent, WallHitEvent } from '@/sim/types';
import { CarFxState } from './CarFxState';
import { ExhaustFx } from './ExhaustFx';
import { FloorSparks } from './FloorSparks';
import type { StampFn } from './MarkTrail';
import { ParticleEmitter } from './ParticleEmitter';
import type { ParticleLayer } from './ParticlePainter';
import { ParticleSystem } from './ParticleSystem';
import { SkidMarks } from './SkidMarks';
import { readTyres } from './TyreSignals';
import { TyreSmoke, type TrackWidth } from './TyreSmoke';
import { WallEffects } from './WallEffects';
import { FORMULA_WHEELS, type WheelLayout } from './WheelLayout';

export interface CarEffectsOptions {
  /** Every random choice of the effects follows from this number. */
  seed: number;
  /** Leaves a permanent mark on the ground, normally `(x, y, s, c) => ground.stamp(x, y, s, c)`. */
  stamp: StampFn;
  /** Gives the road width, to find its dirty edges. Without it no edge dust is kicked up. */
  track?: TrackWidth;
  /** Size of the particle pool, default 1024. */
  capacity?: number;
  wheels?: WheelLayout;
}

/** A frame longer than this is treated as this long: after a pause the effects do not catch up in one go. */
const MAX_DT = 0.1;
const MAX_MOVE = 12;

/**
 * Everything cosmetic that cars cause: tyre smoke, skid marks, sparks, exhaust flames and hot air, brake
 * dust, crash debris and camera shake.
 * It reads car state and simulation events and never writes to either, so it can be left out, run at any
 * frame rate or differ between machines without touching the race.
 *
 * Per frame: `update` once after the simulation steps, then `draw` (once after the scene, or the `ground`
 * layer before the cars and the `air` layer after them).
 */
export class CarEffects {
  readonly particles: ParticleSystem;
  readonly skidMarks: SkidMarks;
  private readonly states: CarFxState[] = [];
  private readonly tyreSmoke: TyreSmoke;
  private readonly floorSparks: FloorSparks;
  private readonly exhaust: ExhaustFx;
  private readonly walls: WallEffects;

  constructor(options: CarEffectsOptions) {
    const wheels = options.wheels ?? FORMULA_WHEELS;
    this.particles = new ParticleSystem(options.capacity ?? 1024);
    const emitter = new ParticleEmitter(this.particles, mulberry32(options.seed));
    this.skidMarks = new SkidMarks(options.stamp, wheels);
    this.tyreSmoke = new TyreSmoke(emitter, wheels, options.track ?? null);
    this.floorSparks = new FloorSparks(emitter, options.seed);
    this.exhaust = new ExhaustFx(emitter, wheels);
    this.walls = new WallEffects(emitter, options.stamp);
  }

  /** Tell the effects what colours a car's broken bodywork has. Unset cars shed bare carbon. */
  setLivery(carId: number, body: Rgb, accent: Rgb): void {
    const st = this.state(carId);
    st.body = body;
    st.accent = accent;
  }

  /**
   * Advance the effects by one rendered frame.
   * @param cars every car, in simulation order
   * @param inputs what each driver asked for in the latest step, indexed by car id like Simulation.step
   * @param events everything the simulation steps reported since the previous call
   * @param dt seconds since the previous call
   */
  update(
    cars: readonly Car[],
    inputs: readonly CarInput[],
    events: readonly SimEvent[],
    dt: number,
  ): void {
    const h = Math.min(Math.max(dt, 0), MAX_DT);
    for (const car of cars) this.trackMovement(car);
    for (const e of events) {
      if (e.type === 'wallHit') this.hit(cars, e);
      else {
        // two cars touching throw the same sparks and carbon as a wall: one burst from each car
        const blow = { type: 'wallHit', x: e.x, y: e.y, impact: e.impact, slide: 0 } as const;
        this.hit(cars, { ...blow, carId: e.carId, nx: e.nx, ny: e.ny });
        this.hit(cars, { ...blow, carId: e.otherId, nx: -e.nx, ny: -e.ny });
      }
    }
    if (h > 0)
      for (const car of cars) {
        const st = this.state(car.id);
        const input = inputs[car.id] ?? car;
        readTyres(car, input, st.tyres);
        this.skidMarks.update(car, st.tyres);
        this.tyreSmoke.update(car, st, h);
        this.floorSparks.update(car, st, input.brake, h);
        this.exhaust.update(car, st, input, h);
        this.walls.scrape(car, st, h);
      }
    this.particles.update(h);
  }

  private hit(cars: readonly Car[], e: WallHitEvent): void {
    const car = cars[e.carId]?.id === e.carId ? cars[e.carId] : cars.find((c) => c.id === e.carId);
    if (car) this.walls.hit(e, car, this.state(car.id));
  }

  /** Draw the particles. See ParticleSystem.draw for the layers. */
  draw(ctx: CanvasRenderingContext2D, cam: FollowCamera, layer: ParticleLayer = 'all'): void {
    this.particles.draw(ctx, cam, layer);
  }

  /**
   * The camera shake that this car's impacts asked for since the last call, 0..1. Collecting it clears it:
   * `cam.shake = Math.min(1, cam.shake + fx.takeShake(playerCar.id))`.
   */
  takeShake(carId: number): number {
    const st = this.states[carId];
    if (!st) return 0;
    const shake = st.shake;
    st.shake = 0;
    return shake;
  }

  /** The car was put somewhere by hand (reset to the track): do not draw marks from the old place to the new. */
  teleported(carId: number): void {
    this.skidMarks.lift(carId);
    const st = this.state(carId);
    st.seen = false;
    st.wallKnown = false;
    st.scrapePen.lift();
  }

  /** Remove all particles, e.g. when a session restarts. Marks on the ground belong to the ground. */
  clear(): void {
    this.particles.clear();
    for (const st of this.states) st.shake = 0;
  }

  private trackMovement(car: Car): void {
    const st = this.state(car.id);
    const dx = car.x - st.prevX;
    const dy = car.y - st.prevY;
    // a jump further than any car can drive in a frame means the car was put somewhere else
    const driven = st.seen && dx * dx + dy * dy < MAX_MOVE * MAX_MOVE;
    st.moveX = driven ? dx : 0;
    st.moveY = driven ? dy : 0;
    st.prevX = car.x;
    st.prevY = car.y;
    st.seen = true;
  }

  private state(carId: number): CarFxState {
    let st = this.states[carId];
    if (!st) {
      // made the first time a car is seen; ids are small and dense, as the simulation hands them out
      for (let k = this.states.length; k <= carId; k++) this.states[k] = new CarFxState();
      st = this.states[carId] ?? new CarFxState();
    }
    return st;
  }
}
