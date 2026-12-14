import { angDiff, clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { SpeedProfile } from './SpeedProfile';

/** How one opponent drives. Fixed per driver, so a race replays the same way. */
export interface DriverStyle {
  /** share of the speed profile this driver dares to use, about 0.9 .. 1 */
  readonly pace: number;
  /** metres right of the centre line the driver likes to run on when alone */
  readonly line: number;
}

/** Cars closer than this across the track are in each other's way, metres. */
const SIDE_CLEARANCE = 2.6;
/** Room kept between the car and the barrier when moving over, metres. */
const WALL_MARGIN = 1.7;
/** How fast the wanted line moves across the track, m/s. */
const LINE_SHIFT = 3.2;
/** How far ahead other cars matter, metres plus seconds of travel. */
const LOOK_BASE = 14;
const LOOK_TIME = 0.55;

/**
 * An opponent: follows the lap like the autopilot, and deals with traffic. A slower car ahead is passed on
 * the side with more room; if there is none the driver lifts and waits. It reads the other cars' state and
 * nothing else, keeps no clock and rolls no dice.
 */
export class RaceDriver implements Driver {
  /** the line being driven right now, metres right of the centre */
  private offset: number;

  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    private readonly cars: readonly Car[],
    private readonly style: DriverStyle,
    /** seconds per call of control(), to move the line at a real rate */
    private readonly dt: number,
  ) {
    this.offset = style.line;
  }

  control(car: Car): CarInput {
    const v = car.speed;
    const limit = this.track.widthAt(car.lapDistance) / 2 - WALL_MARGIN;
    const ahead = this.carAhead(car, LOOK_BASE + v * LOOK_TIME);
    let wanted = this.style.line;
    let cap = Infinity;
    if (ahead) {
      const gap = this.track.wrap(ahead.lapDistance - car.lapDistance);
      // pass on the side with more room; if the gap is too narrow, sit behind
      const right = limit - ahead.trackOffset;
      const left = limit + ahead.trackOffset;
      const side = right >= left ? 1 : -1;
      if (Math.max(right, left) >= SIDE_CLEARANCE + 0.4)
        wanted = ahead.trackOffset + side * SIDE_CLEARANCE;
      if (Math.abs(ahead.trackOffset - car.trackOffset) < SIDE_CLEARANCE - 0.5)
        cap = ahead.speed + (gap - car.spec.length - 1.5) * 1.2;
    }
    wanted = clamp(wanted, -limit, limit);
    this.offset += clamp(wanted - this.offset, -LINE_SHIFT * this.dt, LINE_SHIFT * this.dt);

    const [tx, ty] = this.track.pointBeside(car.lapDistance + 5 + v * 0.3, this.offset);
    const steer = clamp(angDiff(Math.atan2(ty - car.y, tx - car.x), car.heading) * 3.5, -1, 1);
    const target = Math.min(
      cap,
      this.style.pace *
        Math.min(this.profile.at(car.lapDistance), this.profile.at(car.lapDistance + v * 0.15)),
    );
    const err = target - v;
    return {
      steer,
      throttle: err > 0 ? clamp(err * 0.6, 0.15, 1) : 0,
      brake: err < -0.5 ? clamp(-err * 0.35, 0, 1) : 0,
    };
  }

  /** The nearest car within `reach` metres ahead on the lap that is not going faster than this one. */
  private carAhead(car: Car, reach: number): Car | null {
    let best: Car | null = null;
    let bestGap = reach;
    for (const other of this.cars) {
      if (other === car) continue;
      const gap = this.track.wrap(other.lapDistance - car.lapDistance);
      if (gap <= 0.5 || gap >= bestGap || other.speed > car.speed + 2) continue;
      best = other;
      bestGap = gap;
    }
    return best;
  }
}
