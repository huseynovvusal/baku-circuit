import { clamp } from '@/core/math';
import { PX_PER_M } from '@/core/units';
import { readTyres, type TyreSignals } from '@/fx/TyreSignals';
import { TYRE_R } from '@/models/car/frame';
import { WHEEL_BLUR, WHEEL_PHASES } from '@/models/car/running';
import type { Car } from '@/sim/Car';

/** Tyre radius in metres. */
const WHEEL_RADIUS = TYRE_R / PX_PER_M;
/** The wheel pattern repeats every quarter turn: this far down the road. */
const PATTERN_LENGTH = (WHEEL_RADIUS * Math.PI) / 2;
/**
 * The pattern may step at most this often per second. A real wheel turns 35 times a second at top speed:
 * shown as it is, it would strobe backwards. Up to the cap the wheel is seen rolling, faster it is shown at
 * the cap, and above BLUR_SPEED it is a smear.
 */
const MAX_STEPS_PER_S = 18;
const BLUR_SPEED = 24;
/** Road-wheel angle at full lock, radians. Small enough that the tyres stay inside the box of the model. */
const FULL_LOCK = 0.36;
/** Steering is drawn in steps this small, so a car on a steady line does not have to be stacked again. */
const STEER_STEP = 0.03;

/** Brake disc heat: what a full stop from top speed adds per second, and how quickly it cools, 1/s. */
const HEAT_GAIN = 2;
const COOL_RATE = 0.45;
const REAR_SHARE = 0.6;
/** Reference speed for the heat that braking puts in, m/s. */
const HEAT_SPEED = 80;

/** Full throttle above this speed leaves hot air shimmering behind the exhaust, m/s. */
const HAZE_SPEED = 15;

/** The drag reduction flap: flat out, straight and fast for this long opens it. */
const DRS_SPEED = 66;
const DRS_DELAY = 0.6;
const DRS_MOVE = 7;

/**
 * What a car's moving parts are doing, for drawing only: how far the wheels have turned, how hot the brakes
 * are, whether the brake light is on and the rear wing flap open. It reads the car after each simulation step
 * and never writes to it, so the race is the same with or without it.
 */
export class CarAnim {
  /** how far the front and rear wheels have turned, in pattern steps (WHEEL_PHASES to a quarter turn) */
  frontTurn = 0;
  rearTurn = 0;
  frontBlur = false;
  rearBlur = false;
  /** brake disc temperature, 0 cold .. 1 glowing yellow */
  frontHeat = 0;
  rearHeat = 0;
  /** 0..1 */
  brakeLight = 0;
  /** 0 closed .. 1 open */
  drs = 0;
  /** 0..1: hot air shimmering behind the exhaust at full throttle */
  haze = 0;
  /** simulation steps seen, for flicker that must not depend on the frame rate */
  ticks = 0;
  private drsWait = 0;
  private readonly tyres: TyreSignals = { slide: 0, lock: 0, spin: 0 };

  /** Advance by one simulation step of `dt` seconds. */
  step(car: Car, dt: number): void {
    const v = car.forwardSpeed;
    const t = readTyres(car, car, this.tyres);
    const rolling = v / PATTERN_LENGTH;
    const cap = MAX_STEPS_PER_S / WHEEL_PHASES;
    const shown = clamp(rolling, -cap, cap);
    // a locked front stands still; a spinning rear turns at the cap even off the line
    const frontRate = t.lock > 0.5 ? 0 : shown;
    const rearRate = t.spin > 0.3 ? cap : shown;
    this.frontTurn = wrap(this.frontTurn + frontRate * WHEEL_PHASES * dt);
    this.rearTurn = wrap(this.rearTurn + rearRate * WHEEL_PHASES * dt);
    this.frontBlur = Math.abs(v) > BLUR_SPEED && t.lock <= 0.5;
    this.rearBlur = Math.abs(v) > BLUR_SPEED || (t.spin > 0.3 && Math.abs(v) > 4);

    // braking turns speed into heat: power goes with pedal and speed
    const pedal = car.brake * car.brakeBite;
    const heat = v > 1 ? HEAT_GAIN * pedal * Math.min(1.2, v / HEAT_SPEED) * dt : 0;
    const keep = Math.exp(-COOL_RATE * dt);
    this.frontHeat = clamp(this.frontHeat * keep + heat, 0, 1);
    this.rearHeat = clamp(this.rearHeat * keep + heat * REAR_SHARE, 0, 1);
    // the light follows the pedal at once and fades out over a tenth of a second
    this.brakeLight = pedal >= this.brakeLight ? pedal : Math.max(0, this.brakeLight - dt * 10);

    const hot = car.throttle > 0.9 && v > HAZE_SPEED ? 1 : 0;
    this.haze = clamp(this.haze + (hot - this.haze) * Math.min(1, 6 * dt), 0, 1);
    this.ticks = (this.ticks + 1) % 1_000_000;

    const flatOut =
      v > DRS_SPEED && car.throttle > 0.95 && car.brake === 0 && Math.abs(car.steer) < 0.12;
    this.drsWait = flatOut ? this.drsWait + dt : 0;
    const open = this.drsWait > DRS_DELAY;
    this.drs = clamp(this.drs + (open ? dt : -dt) * DRS_MOVE, 0, 1);
  }

  /** The wheel pattern to draw: 0..WHEEL_PHASES-1, or WHEEL_BLUR. */
  frontPattern(): number {
    return this.frontBlur ? WHEEL_BLUR : Math.floor(this.frontTurn) % WHEEL_PHASES;
  }

  rearPattern(): number {
    return this.rearBlur ? WHEEL_BLUR : Math.floor(this.rearTurn) % WHEEL_PHASES;
  }

  /** Is the flap drawn open? */
  get flapOpen(): boolean {
    return this.drs > 0.5;
  }

  /**
   * A number that changes whenever the look of the moving parts changes (it is the stack's cache key).
   * `steer` is the drawn wheel angle from steerAngle.
   */
  key(steer: number): number {
    const s = Math.round(steer / STEER_STEP) + 64;
    return ((s * 8 + this.frontPattern()) * 8 + this.rearPattern()) * 2 + (this.flapOpen ? 1 : 0);
  }
}

/** The angle the front wheels are drawn at for a steering input -1..1, in whole steps. Pure. */
export function steerAngle(steer: number): number {
  return Math.round((clamp(steer, -1, 1) * FULL_LOCK) / STEER_STEP) * STEER_STEP;
}

/** Keeps a pattern step count small without changing which step it shows. */
function wrap(t: number): number {
  const period = WHEEL_PHASES * 64;
  return ((t % period) + period) % period;
}
