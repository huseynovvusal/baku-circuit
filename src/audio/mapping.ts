import { clamp } from '@/core/math';
import type { TyreSignals } from '@/fx/TyreSignals';
import { cycleHz, firingHz, rpmFraction } from './gearbox';

/**
 * Pure mappings from car and world numbers to sound parameters. No Web Audio in here, so all of it can be
 * tested in node. Gains are linear, frequencies in Hz.
 */

export interface EngineTone {
  /** fundamental of the harmonic series: one engine cycle (two crank revolutions) */
  cycleHz: number;
  firingHz: number;
  /** on-load (bright) and overrun (dark) layers */
  pressGain: number;
  overGain: number;
  /** filtered exhaust noise, pulsed at the firing frequency */
  raspGain: number;
  raspHz: number;
  /** low-pass cutoff of the whole engine: opens with revs and load */
  cutoffHz: number;
  /** turbo whistle */
  whistleHz: number;
  whistleGain: number;
  /** MGU-K whine, geared to the crank */
  ersHz: number;
  ersGain: number;
  /** overall level */
  level: number;
}

export function newEngineTone(): EngineTone {
  return {
    cycleHz: 0,
    firingHz: 0,
    pressGain: 0,
    overGain: 0,
    raspGain: 0,
    raspHz: 0,
    cutoffHz: 0,
    whistleHz: 0,
    whistleGain: 0,
    ersHz: 0,
    ersGain: 0,
    level: 0,
  };
}

/** MGU-K to crank gearing used for its whine: about 1,800 Hz at 12,000 rpm. */
const ERS_PER_REV = 9;

export function engineTone(
  rpm: number,
  load: number,
  boost: number,
  ers: number,
  out: EngineTone,
): EngineTone {
  const rf = clamp(rpmFraction(rpm), 0, 1.2);
  const l = clamp(load, 0, 1);
  out.cycleHz = cycleHz(rpm);
  out.firingHz = firingHz(rpm);
  out.pressGain = 0.2 + 0.8 * l;
  out.overGain = 0.12 + 0.5 * (1 - l);
  out.raspGain = (0.1 + 0.55 * l) * (0.3 + 0.7 * rf);
  out.raspHz = clamp(out.firingHz * 2.2, 250, 5000);
  out.cutoffHz = 900 + rf * (1600 + 5400 * l);
  const b = clamp(boost, 0, 1);
  out.whistleHz = 2400 + 3400 * b;
  out.whistleGain = 0.05 * b ** 1.5;
  out.ersHz = (rpm / 60) * ERS_PER_REV;
  out.ersGain = ers > 0 ? 0.018 * ers : 0.03 * -ers;
  out.level = 0.45 + 0.4 * Math.min(rf, 1) + 0.15 * l;
  return out;
}

/** Speed of sound, m/s. */
const SOUND = 343;

/**
 * Doppler factor for a source heard by a moving listener: f_heard = f * factor.
 * Positions in metres, velocities in m/s.
 */
export function doppler(
  sx: number,
  sy: number,
  svx: number,
  svy: number,
  lx: number,
  ly: number,
  lvx: number,
  lvy: number,
): number {
  const dx = lx - sx;
  const dy = ly - sy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-3) return 1;
  const ux = dx / d;
  const uy = dy / d;
  // source speed towards the listener, listener speed towards the source
  const vs = svx * ux + svy * uy;
  const vl = -(lvx * ux + lvy * uy);
  return clamp((SOUND + vl) / (SOUND - Math.min(vs, SOUND * 0.8)), 0.5, 2);
}

/** Loudness of a car `d` metres away relative to one beside you. */
export function distanceGain(d: number): number {
  return 1 / (1 + (Math.max(0, d) / 9) ** 1.35);
}

/** Air and buildings take the top off distant engines. */
export function airCutoff(d: number): number {
  return clamp(9000 * (40 / (40 + Math.max(0, d))), 500, 9000);
}

/**
 * Stereo position -1 (left) .. 1 (right) of a point (dx, dy) metres from the listener, for a listener facing
 * `heading` (the chase camera looks along the car). World y points south, so right of heading h is
 * (-sin h, cos h).
 */
export function panOf(dx: number, dy: number, heading: number): number {
  const d = Math.hypot(dx, dy);
  if (d < 1e-3) return 0;
  const right = (-Math.sin(heading) * dx + Math.cos(heading) * dy) / d;
  return clamp(right * 0.85, -1, 1);
}

export interface TyreTone {
  squealGain: number;
  squealHz: number;
  /** road roar of four tyres rolling */
  rollGain: number;
  rollCutoffHz: number;
}

export function newTyreTone(): TyreTone {
  return { squealGain: 0, squealHz: 1000, rollGain: 0, rollCutoffHz: 200 };
}

/**
 * Squeal from the same signals the smoke uses. A slide sings highest, a locked front lower and rougher,
 * wheelspin in between. `sideSpeed` (m/s) bends the pitch of a slide.
 */
export function tyreTone(
  t: TyreSignals,
  speed: number,
  sideSpeed: number,
  out: TyreTone,
): TyreTone {
  const slide = clamp(t.slide, 0, 1);
  const lock = clamp(t.lock, 0, 1);
  const spin = clamp(t.spin, 0, 1);
  const total = slide + lock + spin;
  const level = Math.max(slide * 0.9, lock, spin * 0.75);
  out.squealGain = 0.35 * level ** 1.2;
  out.squealHz =
    total > 1e-3
      ? (slide * (1150 + 18 * Math.min(Math.abs(sideSpeed), 15)) + lock * 780 + spin * 950) / total
      : 1000;
  const v = clamp(speed / 90, 0, 1.2);
  out.rollGain = 0.12 * v ** 1.3;
  out.rollCutoffHz = 180 + 900 * v;
  return out;
}

/** Ridges on a kerb are about this far apart, metres: the rumble's pitch is speed / spacing. */
export const KERB_RIDGE = 0.45;

export function kerbHz(speed: number): number {
  return clamp(Math.abs(speed) / KERB_RIDGE, 12, 220);
}

/** Closing speed (m/s) at which a hit is as loud as it gets: the WallEffects' full impact. */
const FULL_HIT = 24;

/** 0..1 loudness of a hit at `impact` m/s. */
export function impactLevel(impact: number): number {
  return clamp((impact - 0.5) / FULL_HIT, 0, 1) ** 0.6;
}

/**
 * Turns a rate of events per second into whole events for a frame, carrying the fraction: returns
 * [events now, carry for next frame].
 */
export function eventsDue(carried: number, rate: number, dt: number, most = 8): [number, number] {
  const total = carried + Math.max(0, rate) * Math.max(0, dt);
  const n = Math.min(most, Math.floor(total));
  return [n, n === most ? 0 : total - n];
}
