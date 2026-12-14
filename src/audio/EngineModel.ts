import { clamp } from '@/core/math';
import {
  gearFor,
  GRID_RPM,
  IDLE_RPM,
  LAUNCH_RPM,
  LIMITER_RPM,
  rpmFraction,
  rpmInGear,
} from './gearbox';

/** What the engine sound needs from the car each frame. */
export interface EngineInput {
  /** road speed, km/h, never negative */
  kmh: number;
  reversing: boolean;
  /** pedals, 0..1 */
  throttle: number;
  brake: number;
  /** rear wheelspin, 0..1 (fx/TyreSignals) */
  spin: number;
  /** held on the grid with the clutch in: the throttle sets revs up to GRID_RPM, no gear */
  held?: boolean;
  /** multiplier on revs while the clutch bites at the start (StartSounds.clutchBog), 1 = none */
  bog?: number;
}

/** How long an upshift cuts the drive, seconds. */
export const CUT_SECONDS = 0.04;
/** How long the throttle blip of a downshift lasts, seconds, and how far it lifts the revs. */
const BLIP_SECONDS = 0.11;
const BLIP_RPM = 700;
/** Extra rpm when the rear wheels spin fully. */
const SPIN_RPM = 1500;
/** Seconds the exhaust keeps popping after a lift at high revs. */
const OVERRUN_SECONDS = 1.4;

const follow = (v: number, target: number, dt: number, tau: number): number =>
  v + (target - v) * (1 - Math.exp(-dt / tau));

/**
 * A small model of the power unit for the sound: engine speed, gear, load, turbo boost, the electric machine,
 * gear-shift cuts, the limiter and overrun pops. Pure and deterministic: no clock, no randomness, so it can be
 * tested and runs the same for every frame rate (time constants, not per-frame factors).
 */
export class EngineModel {
  rpm = IDLE_RPM;
  gear = 0;
  /** smoothed throttle as the engine feels it, 0..1; drops during a shift cut */
  load = 0;
  /** turbo boost, 0..1, spools up behind the throttle */
  boost = 0;
  /** electric machine: + deploying, - harvesting under braking, -1..1 */
  ers = 0;
  /** true while the engine bounces off the rev limiter */
  limiter = false;
  /** 0..1, how hard the exhaust pops on the overrun */
  crackle = 0;
  /** +1 if the last update changed up a gear, -1 if down, else 0 */
  shift = 0;
  /** true on the update the driver lifted off a boosted engine: the wastegate dumps */
  dump = false;
  /** true on the update an upshift under power starts its torque cut */
  cutStart = false;
  private cutLeft = 0;
  private blipLeft = 0;
  private overrun = 0;
  private lastThrottle = 0;

  update(inp: EngineInput, dt: number): this {
    const throttle = clamp(inp.throttle, 0, 1);
    const gear = inp.held ? 0 : gearFor(inp.kmh, inp.reversing);
    this.shift = gear > this.gear && this.gear >= 1 ? 1 : gear < this.gear && gear >= 1 ? -1 : 0;
    this.gear = gear;
    this.cutStart = this.shift === 1 && throttle > 0.3;
    if (this.cutStart) this.cutLeft = CUT_SECONDS;
    if (this.shift === -1) {
      this.blipLeft = BLIP_SECONDS;
      this.overrun = Math.max(this.overrun, 0.6);
    }

    let target = rpmInGear(inp.kmh, gear);
    if (gear === 1) {
      // on power the clutch slips to hold launch revs until first gear catches up with them
      target = Math.max(target, IDLE_RPM + (LAUNCH_RPM - IDLE_RPM) * throttle);
    } else if (inp.held) {
      target = IDLE_RPM + throttle * (GRID_RPM - IDLE_RPM);
    } else if (gear === 0) {
      // free revving in neutral: full throttle runs into the limiter
      target = IDLE_RPM + throttle * (LIMITER_RPM + 400 - IDLE_RPM);
    }
    target *= inp.bog ?? 1;
    target += clamp(inp.spin, 0, 1) * SPIN_RPM;
    if (this.blipLeft > 0) target += BLIP_RPM * (this.blipLeft / BLIP_SECONDS);
    this.limiter = target >= LIMITER_RPM;
    target = clamp(target, IDLE_RPM, LIMITER_RPM);
    const tau = gear === 0 ? (target > this.rpm ? 0.09 : 0.3) : this.shift !== 0 ? 0.012 : 0.03;
    this.rpm = follow(this.rpm, target, dt, tau);

    this.cutLeft = Math.max(0, this.cutLeft - dt);
    this.blipLeft = Math.max(0, this.blipLeft - dt);
    const cutting = this.cutLeft > 0;
    this.load = follow(this.load, cutting ? 0.1 : throttle, dt, 0.03);

    const rf = rpmFraction(this.rpm);
    const lifted = this.lastThrottle > 0.6 && throttle < 0.2;
    this.dump = lifted && this.boost > 0.4;
    if (lifted && this.rpm > 8000) this.overrun = 1;
    this.overrun = Math.max(0, this.overrun - dt / OVERRUN_SECONDS);
    this.crackle = throttle < 0.2 ? this.overrun * clamp((rf - 0.45) / 0.45, 0, 1) : 0;

    const spool = throttle * clamp((rf - 0.5) / 0.4, 0, 1);
    this.boost = follow(this.boost, spool, dt, spool > this.boost ? 0.35 : 0.15);
    const speedShare = clamp(inp.kmh / 120, 0, 1);
    const ers = throttle > 0.5 ? throttle * speedShare : -clamp(inp.brake, 0, 1) * speedShare;
    this.ers = follow(this.ers, ers, dt, 0.12);
    this.lastThrottle = throttle;
    return this;
  }
}
