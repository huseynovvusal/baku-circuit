import { angDiff, clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import { PIT_SPEED_LIMIT } from '@/sim/PitLimiter';
import type { CarInput } from '@/sim/types';
import { BOX_LINE, FAST_LANE, PIT_LANE_HALF, PIT_STRIP_HALF, type PitLane } from '@/world/PitLane';
import type { SpeedProfile } from './SpeedProfile';
import { yawAuthority } from './steering';

/** What a car does on this pass through the lane. */
export interface PitRun {
  /** metres along the lane where the car should stand still; null: drive on */
  readonly stopAt: number | null;
  /** metres along the lane of the box the car pulls away from; null when it has not stopped */
  readonly leftFrom: number | null;
  /** red flag: stand still in the fast lane at this many metres along it (the queue's head); left out: none */
  readonly holdAt?: number | null;
  /** bodies besides the cars that the car must not run into (the safety car turning in ahead); left out: none */
  readonly bodies?: readonly Car[];
}

/** Speed the driver holds between the speed lines, m/s (a little under the limit). */
export const PIT_CRUISE = PIT_SPEED_LIMIT - 0.5;
/** Where the lane runs on the track's edge the car keeps this far towards the track from the lane centre, metres. */
const STRIP_LINE = 0.5;
/**
 * Braking planned down to the limit before the speed line, m/s^2, and for the stop in the box (a real car pulls
 * up on its marks from the limit in about 35 m).
 */
const LIMIT_DECEL = 20;
const STOP_DECEL = 7;
/** Sideways grip planned for the lane's bends, m/s^2. */
const LANE_GRIP = 14;
/** The bends are looked for this far ahead, in steps, and braked for at this rate, metres and m/s^2. */
const BEND_LOOK = 40;
const BEND_STEP = 2;
const BEND_DECEL = 10;
/** The car moves from the fast lane into the box over this stretch, ending this far before the stop, metres. */
const INTO_BOX = 16;
const INTO_BOX_END = 6;
/** After a stop it pulls back out over this stretch, starting this far past the box, metres. */
const OUT_OF_BOX = 15;
const OUT_OF_BOX_START = 2;
/** Leaving the lane the car stays this far in from the track's left edge, metres (the exit blend line). */
const EXIT_EDGE = 1.7;
/** Along the pit exit line the car's centre stays this far on the lane side of it, metres (half a car). */
const EXIT_LINE_KEEP = 1;
/**
 * Heading for the lane the car keeps this far in from the track's left edge until the lane itself is on that
 * side (the lane leaves the lap from the middle of the road; a car about to pit gets out of the racing line).
 */
const ENTRY_EDGE = 2;
/** Gap kept to a car ahead in the same lane, metres between centres. */
const FOLLOW_GAP = 9;
/** Plus this many seconds of the car's own speed, and the braking planned to keep it, m/s^2. */
const FOLLOW_HEADWAY = 0.25;
const FOLLOW_DECEL = 12;
/** Cars bound for the lane are queued for up to this far ahead (lane metres) and this far off the lane's line. */
const QUEUE_AHEAD = 60;
const QUEUE_SIDE = 4.5;
const FREE_RUN: PitRun = { stopAt: null, leftFrom: null };
/** Too close: m/s slower than the car ahead per metre short of the gap. */
const FOLLOW_OPEN = 0.4;
/**
 * Cars this far to either side count as ahead in the same lane, metres between centres: more than a car's
 * width, so a car the lane is about to merge with is followed too; less than fast lane to box line.
 */
const FOLLOW_SIDE = 3.2;
/** Below this speed with nothing to do the pedals are left alone (the brake at a standstill is reverse). */
const STILL = 0.4;

function smooth(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

/**
 * Drives a car along the pit lane: in the fast lane at just under the limit, into its box and to a stop at an
 * exact spot, out of the box and back to the track at the lane's end. Used by the computer cars, by the
 * player's auto-park and by the session garages. Reads the car, the lane and the cars around; no clock, no dice.
 */
export class PitDriver {
  constructor(
    private readonly lane: PitLane,
    private readonly profile: SpeedProfile,
    private readonly cars: readonly Car[],
    /** is a car in the lane or on its way in? Such cars are queued for by lane order on the way in */
    private readonly bound: (carId: number) => boolean = () => false,
  ) {}

  /** Metres right of the lane centre the car aims for at s. */
  lineAt(s: number, run: PitRun): number {
    const lane = this.lane;
    const w = clamp(
      (lane.halfWidthAt(s) - PIT_STRIP_HALF) / (PIT_LANE_HALF - PIT_STRIP_HALF),
      0,
      1,
    );
    const base = STRIP_LINE + (FAST_LANE - STRIP_LINE) * w;
    let box = 0;
    if (run.stopAt !== null)
      box = Math.max(box, smooth((s - (run.stopAt - INTO_BOX_END - INTO_BOX)) / INTO_BOX));
    if (run.leftFrom !== null)
      box = Math.max(box, 1 - smooth((s - (run.leftFrom + OUT_OF_BOX_START)) / OUT_OF_BOX));
    const line = base + (BOX_LINE - base) * box;
    // before the first speed line and past the last the lane runs on the track: the car keeps to its left edge
    if (s < lane.limitFrom) return Math.min(line, lane.edgeLateralAt(s, ENTRY_EDGE));
    if (s <= lane.limitTo) return line;
    // and on the pit side of the exit line while it runs (crossing it is a penalty)
    const keep = s <= lane.exitLineTo ? lane.lineLateralAt(s) - EXIT_LINE_KEEP : Infinity;
    return Math.min(line, lane.edgeLateralAt(s, EXIT_EDGE), keep);
  }

  /** The speed the car may have at s, m/s. */
  speedAt(s: number, run: PitRun, lapDistance: number): number {
    const lane = this.lane;
    let v: number;
    if (s < lane.limitFrom) {
      const left = Math.max(0, lane.limitFrom - 2 - s);
      v = Math.min(
        this.profile.at(lapDistance),
        Math.sqrt(PIT_CRUISE * PIT_CRUISE + 2 * LIMIT_DECEL * left),
      );
    } else if (s <= lane.limitTo) v = PIT_CRUISE;
    else v = 0.9 * this.profile.at(lapDistance);
    // the lane's bends a little ahead too, braked for in time (the swings behind the pit wall are sharp)
    for (let ds = 0; ds <= BEND_LOOK; ds += BEND_STEP) {
      const k = Math.abs(lane.curvatureAt(s + ds));
      if (k > 1e-4) v = Math.min(v, Math.sqrt(LANE_GRIP / k + 2 * BEND_DECEL * ds));
    }
    if (run.stopAt !== null)
      v = Math.min(v, Math.sqrt(2 * STOP_DECEL * Math.max(0, run.stopAt - s)));
    const hold = run.holdAt ?? null;
    if (hold !== null && s <= hold + 1)
      v = Math.min(v, Math.sqrt(2 * STOP_DECEL * Math.max(0, hold - s)));
    return v;
  }

  control(car: Car, run: PitRun): CarInput {
    const lane = this.lane;
    const at = lane.locate(car.x, car.y);
    const s = at.s;
    const v = car.speed;
    // steering: an aim point up the lane on the wanted line, plus part of the bend's own turn
    const ahead = s + Math.max(4, 3 + v * 0.35);
    const [ax, ay] = lane.pointAt(ahead, this.lineAt(ahead, run));
    const aim = angDiff(Math.atan2(ay - car.y, ax - car.x), car.heading) * 3.5;
    const k = lane.curvatureAt(s + v * 0.15);
    const authority = yawAuthority(car, v);
    const ff = authority > 0.05 ? (0.6 * clamp(v / 40, 0, 1) * k * v) / authority : 0;
    const steer = clamp(aim + ff, -1, 1);

    // speed: what the lane allows a little ahead, the stop, and the car in front
    const look = s + v * 0.25;
    let target = Math.min(
      this.speedAt(s, run, car.lapDistance),
      this.speedAt(look, run, car.lapDistance),
    );
    target = Math.min(target, this.followLimit(car, run.bodies ?? []), this.queueLimit(car, s));
    const limiter = s > -10 && s <= lane.limitTo + 2;
    if (target < 0.05 && v < STILL) return { steer, throttle: 0, brake: 0, limiter };
    if (v > target + 0.3 && car.forwardSpeed > 0.6) {
      const brake = clamp((v - target) * 0.3 + 0.1, 0, 1);
      return { steer, throttle: 0, brake, limiter };
    }
    const throttle = clamp((target - v) * 0.6, 0, 1);
    return { steer, throttle, brake: 0, limiter };
  }

  /**
   * On the way in, before the first speed line: cars bound for the lane merge into its single file in lane
   * order, whatever side of the road they come from. The car further back (lane metres, then the higher id)
   * drops in FOLLOW_GAP behind; two cars arriving side by side no longer squeeze into the strip together.
   */
  private queueLimit(car: Car, s: number): number {
    const lane = this.lane;
    if (s >= lane.limitFrom) return Infinity;
    let limit = Infinity;
    for (const other of this.cars) {
      if (other === car || !this.bound(other.id)) continue;
      const at = lane.locate(other.x, other.y);
      const gap = at.s - s;
      if (gap < 0 || gap > QUEUE_AHEAD || (gap === 0 && other.id > car.id)) continue;
      // only cars already on the lane's line: one still racing in the middle of the road is the race driver's
      if (Math.abs(at.lateral - this.lineAt(at.s, FREE_RUN)) > QUEUE_SIDE) continue;
      limit = Math.min(limit, gapSpeed(other.speed, gap - FOLLOW_GAP - FOLLOW_HEADWAY * car.speed));
    }
    return limit;
  }

  /** Speed that keeps FOLLOW_GAP to the nearest car (or other body) ahead in the same lane, m/s. */
  private followLimit(car: Car, bodies: readonly Car[]): number {
    const ca = Math.cos(car.heading);
    const sa = Math.sin(car.heading);
    let limit = Infinity;
    for (const other of [...this.cars, ...bodies]) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const along = dx * ca + dy * sa;
      if (along <= 0 || along > 50) continue;
      const side = -dx * sa + dy * ca;
      if (Math.abs(side) > FOLLOW_SIDE) continue;
      // room to the car ahead beyond the gap and a short time headway: braking as hard as it may, the car
      // behind still stops short of it
      limit = Math.min(
        limit,
        gapSpeed(other.speed, along - FOLLOW_GAP - FOLLOW_HEADWAY * car.speed),
      );
    }
    return limit;
  }
}

/**
 * The speed that closes `room` metres (beyond the gap wanted) to a car ahead at `ahead` m/s and stops short of
 * it braking at FOLLOW_DECEL; with less room than wanted, slower than the car ahead, so the gap opens again.
 */
function gapSpeed(ahead: number, room: number): number {
  if (room >= 0) return Math.sqrt(ahead * ahead + 2 * FOLLOW_DECEL * room);
  return Math.max(0, ahead + room * FOLLOW_OPEN);
}
