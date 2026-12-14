import { clamp } from '@/core/math';

/**
 * The 2026 power unit as the simulation sees it: a combustion engine of about 400 kW and an MGU-K of 350 kW
 * fed by a 4 MJ battery. `CarSpec.powerToWeight` is the whole unit at full deployment; the battery decides how
 * much of the electric half the car gets. Pure functions of plain numbers: deterministic.
 *
 * Rules used (FIA 2026 technical regulations, through press summaries, see docs/reports/race-format.md):
 * - MGU-K 350 kW below 290 km/h, falling linearly to 0 at 355 km/h; in Overtake Mode the full 350 kW holds to
 *   337 km/h and then falls to 0 at 355 km/h.
 * - Energy store window 4 MJ. Recovery capped at 8.0 MJ a lap in the race, 8.5 MJ on a lap with Overtake Mode.
 * Game assumptions: harvest only under braking and when coasting, at most 350 kW; the battery starts the race
 * full; below LOW_SOC the deployment fades out instead of stopping at once (the car's own energy management).
 */

/** Combustion engine and MGU-K power, watts. */
export const ICE_POWER = 400_000;
export const ERS_POWER = 350_000;
/** Usable energy store, joules. */
export const BATTERY = 4_000_000;
/** Most energy recovered in one lap, joules (race; the Overtake lap gets OVERTAKE_HARVEST more). */
export const LAP_HARVEST = 8_000_000;
export const OVERTAKE_HARVEST = 500_000;
/** Extra energy an Overtake Mode grant gives, joules: spent only while the mode is in use. */
export const OVERTAKE_ENERGY = 500_000;
/** MGU-K taper: full power up to TAPER_FROM, none at TAPER_TO (km/h); Overtake Mode holds it to OVERTAKE_FROM. */
export const TAPER_FROM = 290 / 3.6;
export const TAPER_TO = 355 / 3.6;
export const OVERTAKE_FROM = 337 / 3.6;
/** Below this charge the deployment fades towards zero, joules. */
export const LOW_SOC = 1_500_000;
/** Below THRIFT_FROM the car deploys in full whatever the charge, above THRIFT_TO only by the charge, m/s. */
const THRIFT_FROM = 50;
const THRIFT_TO = 65;
/** Recovery: braking recovers ERS_POWER from this speed up; coasting recovers COAST_POWER. */
const HARVEST_FULL_SPEED = 25;
/** Brake pedal from which the MGU-K recovers its full power (the rest goes to the friction brakes). */
const HARVEST_FULL_BRAKE = 0.25;
const COAST_POWER = 120_000;
const COAST_FROM = 20;
/** How far the recovery may run ahead of an even spread over the lap, joules. */
const HARVEST_AHEAD = 1_500_000;

/** The car's mass in kg implied by its power-to-weight figure and the 750 kW unit. */
export function massOf(powerToWeight: number): number {
  return (ICE_POWER + ERS_POWER) / powerToWeight;
}

/** Share 0..1 of the MGU-K's 350 kW the rules allow at a speed (m/s), with or without Overtake Mode. */
export function ersTaper(speed: number, overtake: boolean): number {
  const from = overtake ? OVERTAKE_FROM : TAPER_FROM;
  if (speed <= from) return 1;
  return clamp((TAPER_TO - speed) / (TAPER_TO - from), 0, 1);
}

/** Energy and recovery state of one car. Plain numbers: copied, sent or rewound with the car. */
export class EnergyState {
  /** state of charge, joules */
  soc = BATTERY;
  /** energy recovered since the car last crossed the line, joules */
  lapHarvest = 0;
  /** the recovery cap of this lap, joules */
  lapCap = LAP_HARVEST;
  /** MGU-K power the car may use this tick, watts (for the HUD and the next tick's bookkeeping) */
  ersLimit = ERS_POWER;
  /** electric power deployed and recovered during the last tick, watts */
  deployed = 0;
  harvested = 0;

  /** Back to a full battery and a fresh lap (start of a race or session). */
  reset(): void {
    this.soc = BATTERY;
    this.lapHarvest = 0;
    this.lapCap = LAP_HARVEST;
    this.ersLimit = ERS_POWER;
    this.deployed = this.harvested = 0;
  }
}

/** State of charge as a share of the store, 0..1. */
export function socShare(e: EnergyState): number {
  return clamp(e.soc / BATTERY, 0, 1);
}

/**
 * MGU-K power the car may deploy now, watts: the rules' taper times the car's fade near an empty battery.
 * `extra` is energy outside the battery the car may also spend (an Overtake grant), joules.
 */
export function ersAvailable(e: EnergyState, speed: number, overtake: boolean, extra = 0): number {
  const left = e.soc + extra;
  if (left <= 0) return 0;
  // a low battery is saved for the accelerations, where a joule buys the most time
  const thrifty = clamp((THRIFT_TO - speed) / (THRIFT_TO - THRIFT_FROM), 0, 1);
  const fade = Math.max(clamp(left / LOW_SOC, 0, 1), thrifty);
  return ERS_POWER * ersTaper(speed, overtake) * fade;
}

/** Multiplier on the spec's power for an MGU-K deployment limit, watts. */
export function powerFactorFor(ersLimit: number): number {
  return (ICE_POWER + ersLimit) / (ICE_POWER + ERS_POWER);
}

/**
 * Electric power the car draws for a throttle opening, watts: what the wheels can take (traction) or the unit
 * can give, whichever is less, above what the combustion engine supplies on its own.
 */
export function ersDraw(throttle: number, tractionPower: number, ersLimit: number): number {
  const used = Math.min(tractionPower, ICE_POWER + ersLimit);
  return clamp(throttle, 0, 1) * clamp(used - ICE_POWER, 0, ersLimit);
}

/** Power recovered for the pedals and speed of a tick, watts, before the battery and lap caps. */
export function harvestPower(throttle: number, brake: number, speed: number): number {
  if (brake > 0)
    return (
      ERS_POWER * clamp(brake / HARVEST_FULL_BRAKE, 0, 1) * clamp(speed / HARVEST_FULL_SPEED, 0, 1)
    );
  if (throttle <= 0 && speed > COAST_FROM) return COAST_POWER;
  return 0;
}

/**
 * Most of the lap's recovery cap the car may have used by a point of the lap (share 0..1 from the line): the
 * car's energy management spreads the recovery over the lap, so the braking zones late in the lap still
 * recharge the battery for the last straights instead of finding the cap used up.
 */
export function harvestAllowance(e: EnergyState, lapShare: number): number {
  return Math.min(e.lapCap, e.lapCap * clamp(lapShare, 0, 1) + HARVEST_AHEAD);
}

/**
 * Book one tick: `draw` watts out (taken first from `extra`, the Overtake energy), `harvest` watts in,
 * within the store, the lap's recovery cap and its spread over the lap (`lapShare`, 0..1 from the line).
 * Returns the joules taken from `extra`.
 */
export function bookEnergy(
  e: EnergyState,
  draw: number,
  harvest: number,
  dt: number,
  extra = 0,
  lapShare = 1,
): number {
  let out = Math.max(0, draw) * dt;
  const fromExtra = Math.min(out, Math.max(0, extra));
  out -= fromExtra;
  const taken = Math.min(out, e.soc);
  const room = Math.min(
    BATTERY - (e.soc - taken),
    Math.max(0, harvestAllowance(e, lapShare) - e.lapHarvest),
  );
  const gained = clamp(Math.max(0, harvest) * dt, 0, Math.max(0, room));
  e.soc = e.soc - taken + gained;
  e.lapHarvest += gained;
  e.deployed = (taken + fromExtra) / dt;
  e.harvested = gained / dt;
  return fromExtra;
}

/** A new lap: the recovery count starts again (with the bigger cap on an Overtake lap). */
export function newLap(e: EnergyState, overtakeLap: boolean): void {
  e.lapHarvest = 0;
  e.lapCap = LAP_HARVEST + (overtakeLap ? OVERTAKE_HARVEST : 0);
}
