import { clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { SpeedProfile } from './SpeedProfile';
import { brakeModel, envelope } from './speedPlan';
import { steerAlong } from './steering';

/** Share of the speed profile the pole sitter uses on the formation lap: well inside the limit. */
const FORMATION_PACE = 0.8;
/** The car on pole leads below the cap, so the cars behind can close their gaps. */
const LEADER_SHARE = 0.88;
/** A car further back than it needs to be from the car ahead goes this much quicker in the corners. */
const CATCH_UP = 0.1;
const CATCH_UP_ROOM = 15;
/** Most throttle below LAUNCH_SPEED: no wheelspin on the formation lap. */
const LAUNCH_THROTTLE = 0.45;
const LAUNCH_SPEED = 20;
/** Gap kept to the car ahead: bumper room at a standstill plus seconds of travel, metres and seconds. */
const STAND_AIR = 1.5;
const GAP_TIME = 0.35;
/** Planned deceleration behind the car ahead and into the box, m/s^2. */
const FOLLOW_DECEL = 5;
const STOP_DECEL = 5;
/** Under this speed the brake pedal would select reverse (CarPhysics): coast the last bit instead, m/s. */
const COAST_SPEED = 0.65;
/** From this far before the box the car only coasts and stops, metres. */
const COAST_FROM = 0.45;
/** The car leaves the grid column for the centre line over this stretch after the start, and goes back to
 * it over the same stretch before its box, metres. */
const COLUMN_BLEND = 120;
const COLUMN_HOLD = 25;
const PLAN_STEP = 4;
const PLAN_HORIZON = 200;

/** The box a car parks in after the formation lap. */
export interface FormationBox {
  /** metres right of the centre line (the grid column) */
  readonly offset: number;
  /** metres still to drive to the box centre, from race control; null once the formation lap is over */
  readonly remaining: (car: Car) => number | null;
}

/**
 * Drives the formation lap: one lap in grid order at a gentle pace, single file on the centre line, never
 * closer to the car ahead than the gap it needs to stop behind it, then back into the car's own grid box and
 * stopped there. The speed cap itself is race control's (RaceControl.limit). Reads the cars' state only:
 * the same lap replays the same way.
 */
export class FormationDriver implements Driver {
  private readonly brakes;

  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    /** the car that starts one place ahead; null on pole */
    private readonly ahead: Car | null,
    private readonly box: FormationBox,
    /** the speed cap of the formation lap, m/s */
    private readonly cap: number,
    spec: Car['spec'],
  ) {
    this.brakes = brakeModel(spec, 0.5);
  }

  control(car: Car): CarInput {
    const remaining = this.box.remaining(car) ?? 0;
    const L = this.track.length;
    const v = car.speed;
    const driven = L - remaining;
    // in the grid column at the start and at the end, on the centre line in between
    const out = clamp((driven - COLUMN_HOLD) / COLUMN_BLEND, 0, 1);
    const back = clamp((remaining - COLUMN_HOLD) / COLUMN_BLEND, 0, 1);
    const line = this.box.offset * (1 - Math.min(out, back));
    const steer = steerAlong(this.track, car, line);

    const d = car.lapDistance;
    let room = Infinity;
    if (this.ahead) {
      let gap = this.track.wrap(this.ahead.lapDistance - d);
      if (gap > L / 2) gap -= L;
      room = gap - car.spec.length - STAND_AIR - GAP_TIME * v;
    }
    const pace = FORMATION_PACE * (this.ahead && room > CATCH_UP_ROOM ? 1 + CATCH_UP : 1);
    const corners = envelope(
      (s) => pace * this.profile.at(d + s),
      this.brakes,
      PLAN_HORIZON,
      PLAN_STEP,
    );
    let target = Math.min(corners, this.cap * (this.ahead ? 1 : LEADER_SHARE));
    if (this.ahead) {
      const lead = this.ahead.speed;
      target = Math.min(target, Math.sqrt(lead * lead + 2 * FOLLOW_DECEL * Math.max(0, room)));
    }
    if (remaining < L / 2)
      target = Math.min(target, Math.sqrt(2 * STOP_DECEL * Math.max(0, remaining - COAST_FROM)));
    if (remaining < COAST_FROM) return { steer, throttle: 0, brake: v > COAST_SPEED ? 1 : 0 };
    return { steer, ...this.pedals(v, target) };
  }

  /** Pedals to hold a target speed; never the brake near a standstill, where it would select reverse. */
  private pedals(v: number, target: number): { throttle: number; brake: number } {
    const err = target - v;
    if (err > 0)
      return {
        throttle: clamp(err * 0.4, 0.05, v < LAUNCH_SPEED ? LAUNCH_THROTTLE : 1),
        brake: 0,
      };
    if (v < COAST_SPEED) return { throttle: 0, brake: 0 };
    return { throttle: 0, brake: clamp(-err * 0.25, 0, 1) };
  }
}
