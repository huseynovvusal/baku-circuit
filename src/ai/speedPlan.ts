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
  /** how hard the lead is slowing down right now, m/s^2 (0 when not) */
  readonly decel: number;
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
  const v2 = lead.speed * lead.speed;
  // a lead that is braking may keep braking that hard: it could be stuck behind someone itself
  const at = (s: number): number =>
    Math.min(
      lead.plan(s),
      Math.sqrt(v2 + 2 * LEAD_ACCEL * s),
      Math.sqrt(Math.max(0, v2 - 2 * lead.decel * s)),
    );
  if (lead.room <= 0) return Math.max(0, lead.speed + lead.room * 1.5);
  let best = entrySpeed(lead.speed, lead.room, m);
  for (let s = step; s <= horizon; s += step)
    best = Math.min(best, entrySpeed(at(s), lead.room + s, m));
  return best;
}

export interface Pedals {
  readonly throttle: number;
  readonly brake: number;
}

/** Highest pedal the AI uses below the lock-up speed, where a wheel would lock and smoke. */
const SOFT_PEDAL = 0.78;
/** Above this speed downforce keeps the wheels turning under full pedal, m/s. */
const LOCK_SPEED = 62;
/** Share of the braking grip the AI plans with: below SOFT_PEDAL, so there is pedal left to catch up. */
export const BRAKE_SHARE = 0.68;
/** Seconds ahead the pedals aim at: the speed error is closed over this time. */
export const PEDAL_LEAD = 0.25;
/** Wheelspin at a standing start smokes above this throttle. */
const LAUNCH_THROTTLE = 0.8;
const LAUNCH_SPEED = 21;
/** Throttle per m/s below the target: enough to use full power while chasing the acceleration curve. */
const THROTTLE_GAIN = Number(process.env.TG ?? 1.5);

export interface PedalInput {
  readonly v: number;
  /** the speed wanted now and PEDAL_LEAD seconds of travel ahead */
  readonly target: number;
  readonly targetAhead: number;
  readonly steer: number;
  /** full pedal allowed at any speed: about to hit something */
  readonly urgent: boolean;
  readonly spec: CarSpec;
}

/**
 * Pedals to hold the planned speed. The brake asks for the deceleration that reaches the speed planned a
 * moment ahead, so it builds up along a braking curve and lets off at the apex instead of switching hard
 * on and off. It stays below the pressure that locks a wheel at low speed and lighter with lock on.
 */
export function pedals(p: PedalInput): Pedals {
  const { v, spec } = p;
  const goal = Math.min(p.target, p.targetAhead);
  const drag = spec.dragCoef * v * v + spec.rolling;
  const need = (v - goal) / PEDAL_LEAD;
  if (need > drag + 0.5) {
    const grip = G * (spec.gripBraking + spec.aeroGrip * (v / spec.aeroRefSpeed) ** 2);
    // braking with lock on unloads the inside front: keep the pedal lighter while turning
    const turning = clamp(Math.abs(p.steer) * 1.6, 0, 1);
    const soft = v > LOCK_SPEED ? 1 : SOFT_PEDAL;
    const max = p.urgent ? 1 : Math.min(soft, 1 - 0.45 * turning);
    return { throttle: 0, brake: clamp((need - drag) / grip, 0.05, max) };
  }
  const err = p.target - v;
  if (err <= 0) return { throttle: 0, brake: 0 };
  const launch = v < LAUNCH_SPEED ? LAUNCH_THROTTLE : 1;
  return { throttle: clamp(err * THROTTLE_GAIN, 0.15, launch), brake: 0 };
}
