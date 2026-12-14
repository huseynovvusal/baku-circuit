import { clamp } from '@/core/math';
import type { Car } from './Car';

/**
 * Tyres as lockstep state: compound, wear and temperature on each of the four corners, and the grip that
 * follows from them. Pure arithmetic on the car's own motion, stepped by the simulation tick: no clock, no
 * randomness, so every machine gets the same wear on the same lap.
 *
 * Behaviour after Pirelli's dry range (softer = more grip, more wear, quicker to warm). The numbers are game
 * numbers tuned to Baku (C3/C4/C5 in 2026, a low-wear, low-grip street track where a medium-to-hard one-stop is
 * the expected race): see docs/reports/race-format.md, "Phase 3B: tyres".
 */

export type Compound = 'soft' | 'medium' | 'hard';

/** Softest first; the index is the bit in `TyreState.used`. */
export const COMPOUNDS: readonly Compound[] = ['soft', 'medium', 'hard'];

export interface CompoundSpec {
  /** grip factor on a new tyre inside its window (medium = 1) */
  readonly peak: number;
  /** wear per unit of tyre work, relative to the medium */
  readonly wearRate: number;
  /** heat per unit of tyre work, relative to the medium */
  readonly heatRate: number;
  /** working window, degrees C: full grip between these */
  readonly windowLow: number;
  readonly windowHigh: number;
}

export const COMPOUND_SPECS: Readonly<Record<Compound, CompoundSpec>> = {
  soft: { peak: 1.014, wearRate: 1.4, heatRate: 1.1, windowLow: 80, windowHigh: 112 },
  medium: { peak: 1, wearRate: 1, heatRate: 1, windowLow: 85, windowHigh: 110 },
  hard: { peak: 0.986, wearRate: 0.62, heatRate: 0.88, windowLow: 90, windowHigh: 120 },
};

/** Corners in the order of every per-corner array: front left, front right, rear left, rear right. */
export const CORNERS = ['FL', 'FR', 'RL', 'RR'] as const;

/** Tyre blankets: a set goes on at this temperature, degrees C. */
export const BLANKET_TEMP = 70;
/** Baku track temperature in the late afternoon: a tyre left alone cools towards it, degrees C. */
export const TRACK_TEMP = 38;
/** Wear (0..1) where the tyre falls off the cliff. */
export const CLIFF = 0.75;

/** Grip lost per unit of wear before the cliff, and the extra loss at full wear. */
const WEAR_SLOPE = 0.045;
const CLIFF_LOSS = 0.25;
/** Grip lost per degree under and over the window, and the floors. */
const COLD_SLOPE = 0.0035;
const COLD_FLOOR = 0.82;
const HOT_SLOPE = 0.004;
const HOT_FLOOR = 0.85;
/** Every degree over the window wears the tyre this much faster. */
const HOT_WEAR = 0.05;

/** Tyre work: load share squared times speed, plus a slide term. Scales below set the units. */
const SLIDE_WORK = 1.6;
/** Wear per unit of work per second for a medium (tuned: ~28 laps to the cliff at Baku race pace). */
const WEAR_K = 2.6e-5;
/** Heat per unit of work per second for a medium, degrees C (tuned: ~100 C at race pace). */
const HEAT_K = 0.215;
/** Cooling towards the track temperature, 1/s, standing and per m/s of air speed. */
const COOL_STILL = 0.004;
const COOL_PER_MS = 0.0004;
/** Vertical load from downforce at DOWNFORCE_SPEED, as a share of the car's weight (CarSpec aeroGrip / gripLateral). */
const DOWNFORCE = 1.6;
const DOWNFORCE_SPEED = 90;
/** Load in g beyond which a reading is a crash, not tyre work. */
const MAX_LOAD_G = 4;
const G = 9.81;
/** Share of the cornering load on the outside tyres, of braking on the fronts, of traction on the rears. */
const OUTSIDE_SHARE = 0.6;
const BRAKE_FRONT = 0.7;
const TRACTION_REAR = 0.85;
/** Share of the cornering load on the front pair (a car that pushes in the slow bends). */
const LATERAL_FRONT = 0.6;

/** The tyre set on one car and what is left of it. Plain numbers and arrays only. */
export class TyreState {
  compound: Compound = 'medium';
  /** 0 new .. 1 gone, per corner (FL, FR, RL, RR) */
  readonly wear: number[] = [0, 0, 0, 0];
  /** degrees C, per corner */
  readonly temp: number[] = [BLANKET_TEMP, BLANKET_TEMP, BLANKET_TEMP, BLANKET_TEMP];
  /** grip factor per corner after the latest step */
  readonly cornerGrip: number[] = [1, 1, 1, 1];
  /** grip factor of the car: the mean of the four corners; what the physics gets as surface grip */
  grip = 1;
  /** metres driven on this set */
  distance = 0;
  /** laps on this set before it was fitted (a set used in qualifying) */
  ageAtFit = 0;
  /** bit per compound ever fitted in this race (COMPOUNDS index) */
  used = 0;
  /** sets fitted, the first one included */
  sets = 0;
  /** forward speed after the previous step, for the longitudinal load */
  lastForward = 0;
}

/** What the tyres felt over one step. Accelerations in m/s^2 in the car's frame. */
export interface TyreLoad {
  /** m/s */
  readonly speed: number;
  /** sideways, positive towards the car's right (a right-hand bend) */
  readonly lateral: number;
  /** tyre force along the car per kilogram: positive = driving, negative = braking */
  readonly longitudinal: number;
  /** 0 gripping .. 1 sliding */
  readonly slide: number;
}

export interface TyreSettings {
  /** off: grip stays 1 and nothing wears (the model is skipped) */
  readonly enabled: boolean;
  /** wear multiplier: 1 = a full Grand Prix; short races and the "wear x2/x3" toggle raise it; 0 = no wear */
  readonly wearScale: number;
  /** degrees C the tyres cool towards */
  readonly trackTemp: number;
}

export const TYRES_OFF: TyreSettings = { enabled: false, wearScale: 0, trackTemp: TRACK_TEMP };
export const TYRES_ON: TyreSettings = { enabled: true, wearScale: 1, trackTemp: TRACK_TEMP };

/** Index of a compound in COMPOUNDS, and its bit in `used`. */
export function compoundIndex(c: Compound): number {
  return COMPOUNDS.indexOf(c);
}

/** Put a set on: new unless `wear`/`age` say otherwise, warm from the blankets. Counts for the compound rule. */
export function fitTyres(
  t: TyreState,
  compound: Compound,
  options: { readonly wear?: number; readonly temp?: number; readonly age?: number } = {},
): void {
  t.compound = compound;
  t.wear.fill(clamp(options.wear ?? 0, 0, 1));
  t.temp.fill(options.temp ?? BLANKET_TEMP);
  t.distance = 0;
  t.ageAtFit = options.age ?? 0;
  t.used |= 1 << compoundIndex(compound);
  t.sets++;
  refreshGrip(t);
}

/** Different dry compounds fitted in this race. */
export function compoundsUsed(t: TyreState): number {
  let n = 0;
  for (let i = 0; i < COMPOUNDS.length; i++) if (t.used & (1 << i)) n++;
  return n;
}

/** Laps on the set, whole laps, for the timing tower. */
export function tyreAge(t: TyreState, lapLength: number): number {
  return t.ageAtFit + Math.floor(t.distance / lapLength);
}

/** Grip factor from wear alone: a slow, straight fade, then the cliff. */
export function wearGrip(wear: number): number {
  const w = clamp(wear, 0, 1);
  const over = Math.max(0, (w - CLIFF) / (1 - CLIFF));
  return 1 - WEAR_SLOPE * w - CLIFF_LOSS * over * over;
}

/** Grip factor from temperature alone: 1 inside the window, less when cold or overheated. */
export function tempGrip(spec: CompoundSpec, temp: number): number {
  if (temp < spec.windowLow) return Math.max(COLD_FLOOR, 1 - COLD_SLOPE * (spec.windowLow - temp));
  if (temp > spec.windowHigh) return Math.max(HOT_FLOOR, 1 - HOT_SLOPE * (temp - spec.windowHigh));
  return 1;
}

/** Grip of one corner: compound peak x wear x temperature. */
export function cornerGrip(compound: Compound, wear: number, temp: number): number {
  const spec = COMPOUND_SPECS[compound];
  return spec.peak * wearGrip(wear) * tempGrip(spec, temp);
}

/**
 * Share of a load on each corner (FL, FR, RL, RR), in g. Bends load the outside pair, braking the fronts,
 * driving the rears.
 */
export function cornerLoads(load: TyreLoad, out: number[] = [0, 0, 0, 0]): number[] {
  const lat = clamp(load.lateral / G, -MAX_LOAD_G, MAX_LOAD_G);
  const lon = clamp(load.longitudinal / G, -MAX_LOAD_G, MAX_LOAD_G);
  // a right-hand bend (lat > 0) throws the weight onto the left tyres
  const left = Math.abs(lat) * (lat > 0 ? OUTSIDE_SHARE : 1 - OUTSIDE_SHARE);
  const right = Math.abs(lat) - left;
  const front = lon < 0 ? BRAKE_FRONT : 1 - TRACTION_REAR;
  const along = Math.abs(lon);
  const f = LATERAL_FRONT;
  out[0] = Math.hypot(left * f, (along * front) / 2);
  out[1] = Math.hypot(right * f, (along * front) / 2);
  out[2] = Math.hypot(left * (1 - f), (along * (1 - front)) / 2);
  out[3] = Math.hypot(right * (1 - f), (along * (1 - front)) / 2);
  return out;
}

const loads = [0, 0, 0, 0];

/** Advance the tyres by one step: work from the load wears and heats each corner, the air cools it. */
export function stepTyres(t: TyreState, load: TyreLoad, settings: TyreSettings, dt: number): void {
  const spec = COMPOUND_SPECS[t.compound];
  const v = Math.abs(load.speed);
  cornerLoads(load, loads);
  const cool = COOL_STILL + COOL_PER_MS * v;
  // downforce presses the tyre down: the same force needs less slip, so it costs less rubber and heat
  const press = 1 + DOWNFORCE * (v / DOWNFORCE_SPEED) ** 2;
  for (let i = 0; i < 4; i++) {
    const l = loads[i] ?? 0;
    const work = ((l * l) / press + SLIDE_WORK * load.slide * l) * v;
    const temp = t.temp[i] ?? BLANKET_TEMP;
    const hot = Math.max(0, temp - spec.windowHigh);
    const wear = WEAR_K * spec.wearRate * settings.wearScale * work * (1 + HOT_WEAR * hot) * dt;
    t.wear[i] = Math.min(1, (t.wear[i] ?? 0) + wear);
    t.temp[i] = temp + (HEAT_K * spec.heatRate * work - cool * (temp - settings.trackTemp)) * dt;
  }
  t.distance += v * dt;
  refreshGrip(t);
}

/** Recompute the per-corner and car grip from wear and temperature. */
export function refreshGrip(t: TyreState): void {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const g = cornerGrip(t.compound, t.wear[i] ?? 0, t.temp[i] ?? BLANKET_TEMP);
    t.cornerGrip[i] = g;
    sum += g;
  }
  t.grip = sum / 4;
}

/**
 * Step a car's tyres from its motion over the last tick: cornering from speed x yaw rate, along the car from
 * the change in speed plus the drag the tyres had to push against. Call after the physics step.
 */
export function stepCarTyres(car: Car, settings: TyreSettings, dt: number): void {
  const t = car.tyres;
  const vf = car.forwardSpeed;
  // half the drag: the rest of the push at speed is taken as rolling losses, not tyre slip (a tuning choice)
  const drag = Math.sign(vf) * (0.5 * car.spec.dragCoef * vf * vf + car.spec.rolling);
  stepTyres(
    t,
    {
      speed: car.speed,
      lateral: vf * car.yawRate,
      longitudinal: (vf - t.lastForward) / dt + drag,
      slide: car.slide,
    },
    settings,
    dt,
  );
  t.lastForward = vf;
}

/** The most worn corner, 0..1. */
export function worstWear(t: TyreState): number {
  return Math.max(...t.wear);
}
