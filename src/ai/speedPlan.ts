import { clamp } from '@/core/math';
import type { CarSpec } from '@/sim/CarSpec';

/**
 * Speed planning for the AI, pure functions only. Braking follows the car's own model: deceleration is
 * c0 + c1 * v^2 (grip and downforce plus drag), which has an exact solution, so a braking point can be
 * found without stepping through time.
 */

/** Deceleration of a car under a share of its braking grip: c0 + c1 * v^2, m/s^2. */
export interface BrakeModel {
  readonly c0: number;
  readonly c1: number;
}

const G = 9.81;

export function brakeModel(spec: CarSpec, share: number): BrakeModel {
  return {
    c0: share * G * spec.gripBraking + spec.rolling,
    c1: (share * G * spec.aeroGrip) / spec.aeroRefSpeed ** 2 + spec.dragCoef,
  };
}

/** The fastest a car may go now and still slow to `vEnd` within `dist` metres. */
export function entrySpeed(vEnd: number, dist: number, m: BrakeModel): number {
  if (dist <= 0) return vEnd;
  const k = m.c0 / m.c1;
  return Math.sqrt((vEnd * vEnd + k) * Math.exp(2 * m.c1 * dist) - k);
}

/** Braking distance from `v` down to `vEnd`, metres (0 when already slower). */
export function brakingDistance(v: number, vEnd: number, m: BrakeModel): number {
  if (v <= vEnd) return 0;
  const k = m.c0 / m.c1;
  return Math.log((v * v + k) / (vEnd * vEnd + k)) / (2 * m.c1);
}

/**
 * The speed allowed now by a list of limits ahead: `limit(s)` is the speed wanted `s` metres up the road.
 * Sampled every `step` metres out to `horizon`.
 */
export function envelope(
  limit: (s: number) => number,
  m: BrakeModel,
  horizon: number,
  step: number,
): number {
  let best = limit(0);
  for (let s = step; s <= horizon; s += step) best = Math.min(best, entrySpeed(limit(s), s, m));
  return best;
}

/** What the car ahead will do, as far as a follower can tell. */
export interface LeadCar {
  /** metres from the follower's nose to the lead's tail, minus the room the follower wants to keep */
  readonly room: number;
  readonly speed: number;
  /** the lead's likely speed `s` metres ahead of where it is now */
  readonly plan: (s: number) => number;
}

/** A lead car is assumed to gain no more than this, m/s^2, when it is slower than its plan. */
const LEAD_ACCEL = 8;

/**
 * Fastest speed that lets the follower match the lead wherever the lead is going to slow down: at every
 * point up the road the follower must be able to brake to the lead's speed there with `room` to spare.
 * With negative room the follower is too close already and drops back in proportion.
 */
export function followSpeed(lead: LeadCar, m: BrakeModel, horizon: number, step: number): number {
  const at = (s: number): number =>
    Math.min(lead.plan(s), Math.sqrt(lead.speed * lead.speed + 2 * LEAD_ACCEL * s));
  if (lead.room <= 0) return Math.max(0, lead.speed + lead.room * 1.5);
  let best = entrySpeed(lead.speed, lead.room, m);
  for (let s = step; s <= horizon; s += step)
    best = Math.min(best, entrySpeed(at(s), lead.room + s, m));
  return best;
}

export interface Pedals {
  throttle: number;
  brake: number;
}

/** Highest pedal the AI uses below the lock-up speed, where a wheel would lock and smoke. */
const SOFT_PEDAL = 0.78;
/** Above this speed downforce keeps the wheels turning under full pedal, m/s. */
const LOCK_SPEED = 62;
/** Share of the braking grip the AI plans with: below SOFT_PEDAL, so there is pedal left to catch up. */
export const BRAKE_SHARE = 0.68;
/** Pedal that keeps a car on the planned braking curve, before correction. */
const BRAKE_BASE = BRAKE_SHARE - 0.02;
const BRAKE_GAIN = 0.09;
/** Wheelspin at a standing start smokes above this throttle. */
const LAUNCH_THROTTLE = 0.8;
const LAUNCH_SPEED = 21;

/**
 * Pedals to hold `target`: throttle by the speed error, brakes progressive around the pedal that holds the
 * planned braking curve. Once braking it keeps braking until clearly below the target, so the brake bite
 * is never reset by flicking between pedals. `urgent` allows the full pedal at any speed.
 */
export function pedals(
  target: number,
  v: number,
  steer: number,
  wasBraking: boolean,
  urgent: boolean,
): Pedals {
  const err = target - v;
  if (err < -0.6 || (wasBraking && err < 1)) {
    // braking with lock on unloads the inside front: keep the pedal lighter while turning
    const turning = clamp(Math.abs(steer) * 1.6, 0, 1);
    const soft = v > LOCK_SPEED ? 1 : SOFT_PEDAL;
    const max = urgent ? 1 : Math.min(soft, 0.95 - 0.35 * turning);
    return { throttle: 0, brake: clamp(BRAKE_BASE - err * BRAKE_GAIN, 0.05, max) };
  }
  if (err <= 0) return { throttle: 0.15, brake: 0 };
  const launch = v < LAUNCH_SPEED ? LAUNCH_THROTTLE : 1;
  return { throttle: clamp(err * 0.6, 0.15, launch), brake: 0 };
}
