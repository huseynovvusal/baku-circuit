import { clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { SpeedProfile } from './SpeedProfile';
import {
  BRAKE_SHARE,
  brakeModel,
  entrySpeed,
  envelope,
  pedals,
  PEDAL_LEAD,
  type BrakeModel,
} from './speedPlan';
import { steerAlong } from './steering';

/** Share of the speed profile the pole sitter uses on the formation lap: well inside the limit. */
const FORMATION_PACE = 0.95;
/** The car on pole leads below the cap, so the cars behind can close their gaps. */
const LEADER_SHARE = 0.95;
/** A car further back than it needs to be from the car ahead goes this much quicker in the corners. */
const CATCH_UP = 0.04;
const CATCH_UP_ROOM = 15;
/** Throttle per m/s below the target speed: a follower keeps up with the car ahead out of the corners. */
const THROTTLE_GAIN = 1.2;
/** Most throttle below LAUNCH_SPEED in the first LAUNCH_STRETCH metres: no wheelspin off the grid. */
const LAUNCH_THROTTLE = 0.45;
const LAUNCH_SPEED = 20;
const LAUNCH_STRETCH = 60;
/** Gap kept to the car ahead: bumper room at a standstill plus seconds of travel, metres and seconds. */
const STAND_AIR = 1.5;
const GAP_TIME = 0.35;
/** Below this speed and this close to the box the car is parked by a gentler pedal hold, m/s and metres. */
const PARK_SPEED = 12;
const PARK_FROM = 120;
/** Planned deceleration into the box, m/s^2. */
const STOP_DECEL = 8;
/** Under this speed the brake pedal would select reverse (CarPhysics): coast the last bit instead, m/s. */
const COAST_SPEED = 0.65;
/** From this far before the box the car only coasts and stops, metres. */
const COAST_FROM = 0.45;
/** The car leaves the grid column for the centre line over this stretch after the start, and goes back to
 * it over the same stretch before its box, metres. */
const COLUMN_BLEND = 120;
const COLUMN_HOLD = 25;
const PLAN_STEP = 4;
/** Other cars this far up the road and this close across are followed too, metres. */
const OTHERS_REACH = 150;
const OTHERS_LANE = 2.6;
const PLAN_HORIZON = 200;
/**
 * Making way for the cars that start ahead (a lapped car lining up for a standing restart): this far off the
 * centre line, on its own box's side, at most this fast, metres and m/s. Wide of OTHERS_LANE, so the cars
 * coming by on the centre line do not queue behind it.
 */
const YIELD_OFFSET = 4.6;
const YIELD_SPEED = 14;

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
  private brakes: BrakeModel;
  /** tyre grip the brake model was made for, and the corner speed factor it gives */
  private grip = 1;
  private gripPace = 1;

  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    /** the car that starts one place ahead; null on pole */
    private readonly ahead: Car | null,
    private readonly box: FormationBox,
    /** the speed cap of the formation lap, m/s */
    private readonly cap: number,
    spec: Car['spec'],
    /** every car on the track: one out of grid order in front (a person who passed) is followed too */
    private readonly cars: readonly Car[] = [],
    /** the car must make way for cars that start ahead of it (race control's mustYield) */
    private readonly yieldWay: (car: Car) => boolean = () => false,
  ) {
    this.brakes = brakeModel(spec, BRAKE_SHARE);
  }

  /** Cold or worn tyres: earlier braking and slower corners, as the racing driver plans them. */
  private feelTyres(car: Car): void {
    const grip = car.tyres.grip;
    if (Math.abs(grip - this.grip) <= 0.002) return;
    this.grip = grip;
    this.gripPace = Math.sqrt(grip);
    this.brakes = brakeModel(car.spec, BRAKE_SHARE * grip);
  }

  control(car: Car): CarInput {
    this.feelTyres(car);
    const remaining = this.box.remaining(car) ?? 0;
    const L = this.track.length;
    const v = car.speed;
    const driven = L - remaining;
    // in the grid column at the start and at the end, on the centre line in between
    const out = clamp((driven - COLUMN_HOLD) / COLUMN_BLEND, 0, 1);
    const back = clamp((remaining - COLUMN_HOLD) / COLUMN_BLEND, 0, 1);
    const yielding = this.yieldWay(car);
    const line = yielding
      ? (this.box.offset < 0 ? -1 : 1) * YIELD_OFFSET
      : this.box.offset * (1 - Math.min(out, back));
    const steer = steerAlong(this.track, car, line);

    const d = car.lapDistance;
    let room = Infinity;
    if (this.ahead) {
      let gap = this.track.wrap(this.ahead.lapDistance - d);
      if (gap > L / 2) gap -= L;
      room = gap - car.spec.length - STAND_AIR - GAP_TIME * v;
    }
    const pace =
      FORMATION_PACE * this.gripPace * (this.ahead && room > CATCH_UP_ROOM ? 1 + CATCH_UP : 1);
    const plan = (s: number): number => pace * this.profile.at(d + s);
    const corners = envelope(plan, this.brakes, PLAN_HORIZON, PLAN_STEP);
    // the corners a moment up the road, for the brake pedal to build up along the braking curve
    const reach = v * PEDAL_LEAD;
    const cornersAhead = envelope((s) => plan(s + reach), this.brakes, PLAN_HORIZON, PLAN_STEP);
    let target = this.cap * (this.ahead ? 1 : LEADER_SHARE);
    if (yielding) target = Math.min(target, YIELD_SPEED);
    else if (this.ahead) {
      const lead = this.ahead.speed;
      // the car ahead brakes no harder than this car plans to: room to slow to its speed is enough
      target = Math.min(target, entrySpeed(lead, Math.max(0, room), this.brakes));
    }
    // never past anyone: a car out of its grid place in front on the same line is followed as well
    for (const other of this.cars) {
      if (other === car || other === this.ahead) continue;
      let gap = this.track.wrap(other.lapDistance - d);
      if (gap > L / 2) gap -= L;
      if (gap <= 0 || gap > OTHERS_REACH) continue;
      if (Math.abs(other.trackOffset - car.trackOffset) > OTHERS_LANE) continue;
      const free = gap - car.spec.length - STAND_AIR - GAP_TIME * v;
      target = Math.min(target, entrySpeed(other.speed, Math.max(0, free), this.brakes));
    }
    const stop = (left: number): number =>
      remaining < L / 2 ? Math.sqrt(2 * STOP_DECEL * Math.max(0, left - COAST_FROM)) : Infinity;
    if (remaining < COAST_FROM) return { steer, throttle: 0, brake: v > COAST_SPEED ? 1 : 0 };
    const launch = driven < LAUNCH_STRETCH;
    const now = Math.min(target, corners, stop(remaining));
    // at speed the racing drivers' pedals (braking along the curve, never past the plan into a bend);
    // slow, near the box, the gentle hold that parks the car on its mark
    if (v > PARK_SPEED || remaining > PARK_FROM) {
      const p = pedals({
        v,
        target: now,
        targetAhead: Math.min(target, cornersAhead, stop(remaining - reach)),
        steer: car.steer,
        urgent: false,
        spec: car.spec,
      });
      const most = launch && v < LAUNCH_SPEED ? LAUNCH_THROTTLE : 1;
      return { steer, throttle: Math.min(p.throttle, most), brake: v < COAST_SPEED ? 0 : p.brake };
    }
    return { steer, ...this.pedals(v, now, launch) };
  }

  /** Pedals to hold a target speed; never the brake near a standstill, where it would select reverse. */
  private pedals(v: number, target: number, launch: boolean): { throttle: number; brake: number } {
    const err = target - v;
    if (err > 0)
      return {
        throttle: clamp(
          err * THROTTLE_GAIN,
          0.05,
          launch && v < LAUNCH_SPEED ? LAUNCH_THROTTLE : 1,
        ),
        brake: 0,
      };
    if (v < COAST_SPEED) return { throttle: 0, brake: 0 };
    return { throttle: 0, brake: clamp(-err * 0.25, 0, 1) };
  }
}
