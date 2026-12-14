import { clamp } from '@/core/math';
import type { Driver } from '@/drivers/Driver';
import type { Car } from '@/sim/Car';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import { backToBack, type BackToBack } from './barriers';
import { chooseLine, laneTaken, passSide, SIDE_GAP, within, type Room } from './linePlan';
import type { SpeedProfile } from './SpeedProfile';
import { steerAlong } from './steering';
import {
  brakeModel,
  brakingDistance,
  BRAKE_SHARE,
  envelope,
  followSpeed,
  pedals,
  PEDAL_LEAD,
  type BrakeModel,
} from './speedPlan';
import { carToFollow, neighbours, overlapping, type Neighbour } from './traffic';

/** How one opponent drives. Fixed per driver, so a race replays the same way. */
export interface DriverStyle {
  /** how hard the driver pushes, about 0.9 .. 1 (1 = the full speed profile) */
  readonly pace: number;
  /** metres right of the centre line the driver likes to run on when alone */
  readonly line: number;
}

/** Room kept between the car's centre and the barrier, metres. */
const WALL_MARGIN = 1.7;
/** Extra room kept from a barrier that backs onto another stretch of the lap, metres. */
const BACK_TO_BACK_MARGIN = 0.9;
/** How fast the wanted line moves across the track, m/s. */
const LINE_SHIFT = 3.2;
/** Cars closer than this across the track share a lane, metres. */
const LANE = 2.4;
/** Passing needs at least this much track width all the way, metres. */
const PASS_WIDTH = 10;
/** A pass starts only with this much more room to the barrier than the line needs, metres. */
const PASS_MARGIN = 0.5;
/** A pass carries on into a braking zone only with the nose this far up the other car, share of a length. */
const WELL_ALONGSIDE = 0.5;
/** Off the grid, cars keep their column this far before taking their own line, metres. */
const START_HOLD = 700;
const GRID_LINE = 2.6;
/** How much of the gap between `pace` and 1 a driver really gives away. */
const PACE_SPREAD = 0.55;
/** About the top speed of the car on the longest straight, m/s; `pace` scales it. */
const TOP_SPEED = 94;
/** A slower driver gives away more on the straights than in the corners: that is where passes happen. */
const TOP_SPREAD = 1.5;
/** Lift a little where the barriers close in. */
const NARROW_WIDTH = 9;
const NARROW_PACE = 0.97;
/** Below this room either side of the centre, the home line closes up to the middle, metres. */
const NARROW_LIMIT = 2.3;
/** Air a follower keeps to the car in front: metres plus seconds of travel. */
const FOLLOW_AIR = 1.2;
const FOLLOW_TIME = 0.1;
/** Sideways speed at which the driver lifts to catch a slide, m/s. */
const SLIDE_LIFT = 3;
/** Stopped this long against a barrier, a car backs out for REVERSE_TIME, seconds. */
const STUCK_TIME = 1.5;
const REVERSE_TIME = 1.6;
/** Sampling of the plan up the road, metres. */
const PLAN_STEP = 4;
const MAX_HORIZON = 260;

/**
 * An opponent: follows the lap like the autopilot, and races the cars around it. It plans its speed from the
 * corners ahead and from what the car in front will do there, passes on straights where the track is wide,
 * holds its line beside another car and keeps its grid column into the first corners. It reads the other
 * cars' state and nothing else, keeps no clock and rolls no dice: the same race replays the same way.
 */
export class RaceDriver implements Driver {
  /** the line being driven right now, metres right of the centre */
  private offset: number;
  private readonly pace: number;
  /** a slower driver also lifts earlier at the end of a straight, which is where it gets passed */
  private readonly topSpeed: number;
  /** most throttle the driver uses: a slower one gathers speed more slowly out of the corners */
  private readonly power: number;
  private brakes: BrakeModel | null = null;
  private pass: { id: number; side: -1 | 1 } | null = null;
  /** the car this one gave up passing and drops in behind */
  private yieldTo: number | null = null;
  private travelled = 0;
  private lastDistance: number | null = null;
  private gridSide = 0;
  /** speed and deceleration of the cars around, from the previous call */
  private readonly seen = new Map<number, { speed: number; decel: number; call: number }>();
  private calls = 0;
  /** seconds stopped against something, and seconds left backing out */
  private stopped = 0;
  private reversing = 0;
  private readonly barriers: BackToBack;

  constructor(
    private readonly track: Track,
    private readonly profile: SpeedProfile,
    private readonly cars: readonly Car[],
    private readonly style: DriverStyle,
    /** seconds per call of control(), to move the line at a real rate */
    private readonly dt: number,
  ) {
    this.offset = style.line;
    this.barriers = backToBack(track);
    this.pace = 1 - (1 - style.pace) * PACE_SPREAD;
    this.topSpeed = style.pace >= 1 ? Infinity : (1 - (1 - style.pace) * TOP_SPREAD) * TOP_SPEED;
    this.power = style.pace;
  }

  /** What the driver is up to, for tests and debugging. */
  get intent(): {
    readonly line: number;
    readonly passing: number | null;
    readonly yielding: number | null;
  } {
    return { line: this.offset, passing: this.pass?.id ?? null, yielding: this.yieldTo };
  }

  control(car: Car): CarInput {
    this.odometer(car);
    this.brakes ??= brakeModel(car.spec, BRAKE_SHARE);
    const brakes = this.brakes;
    const v = car.speed;
    const d = car.lapDistance;
    const len = car.spec.length;
    const around = neighbours(this.track, car, this.cars, len + 4, 60 + v * 1.6);
    const room = this.roomAcross(d - 3, 20 + v * 1.2);
    this.watch(around);

    // speed: the corners ahead, then the car ahead
    const own = (s: number): number => this.ownLimit(d + s);
    const horizon = Math.min(MAX_HORIZON, brakingDistance(v, 12, brakes) + 12);
    const free = envelope(own, brakes, horizon, PLAN_STEP);
    const reach = v * PEDAL_LEAD;
    const freeAhead = envelope((s) => own(s + reach), brakes, horizon, PLAN_STEP);
    const soon = envelope((s) => own(s + v), brakes, horizon, PLAN_STEP) < v - 1;

    let lead = carToFollow(around, [car.trackOffset, this.offset], LANE);
    const yielded = around.find((n) => n.car.id === this.yieldTo && n.gap > 0);
    if (yielded && Math.abs(yielded.offset - car.trackOffset) < SIDE_GAP + 1)
      lead = !lead || yielded.gap < lead.gap ? yielded : lead;
    else this.yieldTo = null;
    // two abreast where the road narrows: the car behind gives way and drops in line
    if (this.narrowest(d, Math.max(40, v * 2.5)) < PASS_WIDTH) {
      const abreast = around.find(
        (n) =>
          n.gap > 0 && n.gap < len + 2 && Math.abs(n.offset - car.trackOffset) < SIDE_GAP + 1.5,
      );
      if (abreast && (!lead || abreast.gap < lead.gap)) lead = abreast;
    }
    const follow = lead ? this.followLimit(car, lead, brakes, horizon) : Infinity;

    const passing = this.planPass(car, around, lead, free, follow, soon, room);
    // where the street narrows everyone closes up to the middle, the one line that clears both barriers
    const narrowing = clamp((Math.min(room.left, room.right) - NARROW_LIMIT) / 2, 0, 1);
    const home =
      this.travelled < START_HOLD && this.gridSide !== 0
        ? this.gridSide * GRID_LINE * narrowing
        : this.style.line * narrowing;
    const beside = around.filter(
      (n) =>
        overlapping(n, len, 1.5) ||
        (n.gap < 0 && n.gap > -(len + 4) && Math.abs(n.offset - car.trackOffset) > 1.2),
    );
    const wanted = chooseLine({ current: car.trackOffset, home, room, beside, pass: passing });
    // change lines on the straights; in a bend only slowly, so the car does not swerve while turning
    const bend = clamp(1 - Math.abs(this.track.curvatureAt(d + v * 0.5)) * 30, 0.3, 1);
    const shift = LINE_SHIFT * bend * this.dt;
    this.offset += clamp(wanted - this.offset, -shift, shift);

    const steer = steerAlong(this.track, car, this.offset);
    const stuck = this.recover(car, lead);
    if (stuck) return stuck;
    // sliding wide: ease off until the tyres bite again
    const slide = Math.abs(car.sideSpeed) > SLIDE_LIFT ? v - 2 : Infinity;
    const p = pedals({
      v,
      target: Math.min(free, follow, slide),
      targetAhead: Math.min(freeAhead, follow, slide),
      steer: car.steer,
      urgent: follow < v - 8,
      spec: car.spec,
    });
    return { steer, throttle: Math.min(p.throttle, this.power), brake: p.brake };
  }

  /**
   * A car stopped against a barrier with nobody in front backs out for a moment, steering the other way,
   * then drives on. Returns the input while backing out, null when driving normally.
   */
  private recover(car: Car, lead: Neighbour | null): CarInput | null {
    const blocked = lead !== null && lead.gap < 15 && lead.speed < 3;
    this.stopped = car.speed < 1 && !blocked && this.travelled > 50 ? this.stopped + this.dt : 0;
    if (this.stopped > STUCK_TIME) {
      this.reversing = REVERSE_TIME;
      this.stopped = 0;
    }
    if (this.reversing <= 0) return null;
    this.reversing -= this.dt;
    // backing up turns the nose the other way: steer away from the barrier the car is pointing at
    const side = car.trackOffset > 0 ? 1 : -1;
    return { steer: side, throttle: 0, brake: 1 };
  }

  /** Keep track of how hard the cars around are slowing. */
  private watch(around: readonly Neighbour[]): void {
    this.calls++;
    for (const n of around) {
      const id = n.car.id;
      const was = this.seen.get(id);
      if (!was || was.call !== this.calls - 1) {
        this.seen.set(id, { speed: n.speed, decel: 0, call: this.calls });
        continue;
      }
      const decel = Math.max(0, (was.speed - n.speed) / this.dt);
      was.decel += (decel - was.decel) * 0.3;
      was.speed = n.speed;
      was.call = this.calls;
    }
  }

  /** Distance covered since the start and the grid column, for the first corners. */
  private odometer(car: Car): void {
    if (this.lastDistance === null) {
      this.gridSide = Math.abs(car.trackOffset) > 1 ? Math.sign(car.trackOffset) : 0;
    } else {
      let step = car.lapDistance - this.lastDistance;
      if (step < -this.track.length / 2) step += this.track.length;
      if (step > this.track.length / 2) step -= this.track.length;
      this.travelled += step;
    }
    this.lastDistance = car.lapDistance;
  }

  /** How far from the centre line the car may run over a stretch ahead, metres. */
  private roomAcross(from: number, length: number): Room {
    let left = Infinity;
    let right = Infinity;
    const n = this.track.points.length;
    for (let s = 0; s <= length; s += 5) {
      const at = from + s;
      const half = this.track.widthAt(at) / 2 - WALL_MARGIN;
      const i = Math.round(this.track.wrap(at) / this.track.step) % n;
      left = Math.min(left, half - (this.barriers.left[i] ? BACK_TO_BACK_MARGIN : 0));
      right = Math.min(right, half - (this.barriers.right[i] ? BACK_TO_BACK_MARGIN : 0));
    }
    return { left: Math.max(0, left), right: Math.max(0, right) };
  }

  /** The narrowest the track gets over a stretch ahead, metres. */
  private narrowest(from: number, length: number): number {
    let w = Infinity;
    for (let s = 0; s <= length; s += 5) w = Math.min(w, this.track.widthAt(from + s));
    return w;
  }

  /** The speed this driver wants at a lap distance on its current line, alone on the track. */
  private ownLimit(at: number): number {
    // the inside of a bend is a tighter radius than the centre line the profile was made for
    const k = this.track.curvatureAt(at) * this.offset;
    const narrow = this.track.widthAt(at) < NARROW_WIDTH ? NARROW_PACE : 1;
    const corner = this.pace * narrow * this.profile.at(at) * Math.sqrt(clamp(1 - k, 0.5, 1));
    return Math.min(corner, this.topSpeed);
  }

  private followLimit(car: Car, lead: Neighbour, brakes: BrakeModel, horizon: number): number {
    const at = lead.car.lapDistance;
    const here = Math.max(1, this.profile.at(at));
    const leadPace = clamp(lead.speed / here, 0.85, 1);
    const room =
      lead.gap -
      (car.spec.length + lead.car.spec.length) / 2 -
      (FOLLOW_AIR + FOLLOW_TIME * car.speed);
    return followSpeed(
      {
        room,
        speed: lead.speed,
        decel: this.seen.get(lead.car.id)?.decel ?? 0,
        plan: (s) => leadPace * this.profile.at(at + s),
      },
      brakes,
      horizon,
      PLAN_STEP,
    );
  }

  /**
   * Start, carry on or give up a pass. A pass starts only when a car ahead holds this one up, the track is
   * wide for a while and no braking zone is near; it carries on into a braking zone only when well alongside.
   */
  private planPass(
    car: Car,
    around: readonly Neighbour[],
    lead: Neighbour | null,
    free: number,
    follow: number,
    soon: boolean,
    room: Room,
  ): { target: Neighbour; side: -1 | 1 } | null {
    const len = car.spec.length;
    const v = car.speed;
    const wide = this.narrowest(car.lapDistance, Math.max(60, v * 2.5)) >= PASS_WIDTH;
    if (this.pass) {
      const id = this.pass.id;
      const target = around.find((n) => n.car.id === id);
      if (!target || target.gap < -(len + 2)) {
        this.pass = null; // done, or gone
      } else if (
        target.gap < len * WELL_ALONGSIDE ||
        (wide && !soon && within(target.offset + this.pass.side * SIDE_GAP, room))
      ) {
        return { target, side: this.pass.side };
      } else {
        this.pass = null;
        this.yieldTo = id;
        return null;
      }
    }
    if (!lead || this.travelled < START_HOLD || !wide || soon) return null;
    const heldUp = follow < free - 0.3 || lead.speed < free - 2;
    if (!heldUp || lead.gap > 30 + v * 0.8) return null;
    const id = lead.car.id;
    const taken = (at: number): boolean =>
      laneTaken(around, id, at, LANE, -(len + 2), lead.gap + 20);
    const side = passSide(
      car.trackOffset,
      lead.offset,
      { left: room.left - PASS_MARGIN, right: room.right - PASS_MARGIN },
      taken,
    );
    if (side === 0) return null;
    this.pass = { id, side };
    return { target: lead, side };
  }
}
