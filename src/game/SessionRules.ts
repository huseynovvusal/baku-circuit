import { fitTyres } from '@/sim/Tyres';
import { PIT_CRUISE, PitDriver } from '@/ai/PitDriver';
import type { SpeedProfile } from '@/ai/SpeedProfile';
import { clamp } from '@/core/math';
import { sessionSegments, SEGMENT_BREAK_SECONDS, type QualiFormat } from '@/race/Session';
import { SessionControl, type SessionEvent } from '@/race/SessionControl';
import { CRUISE_SHARE, CRUISE_TOP, lapEstimates, type LapEstimates } from '@/race/SessionPlan';
import type { Car } from '@/sim/Car';
import type { RaceEvent } from '@/race/RaceControl';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { PitLaneInfo } from '@/world/types';
import { BOX_LINE, BAY_LENGTH, PIT_LANE_HALF, PitLane, type LanePosition } from '@/world/PitLane';
import type { GameRules } from './GameRules';

/** Without a drivable pit lane: garage spots from the start of the pit wall, metres. */
const GARAGE_FIRST = 20;
const GARAGE_SPACING = 12;
/** Without a drivable pit lane: parked cars stand this far beyond the lane centre line, on the garage side. */
const GARAGE_SIDE = 2.5;
/** Without a drivable pit lane: a released car joins the track here, this far in from the left edge, this fast. */
const EXIT_AHEAD = 5;
const EXIT_EDGE = 1.8;
const EXIT_SPEED = 20;
/** A car in its garage stands this far left of the lane centre, nose to the lane, metres (garage front 6 m). */
const GARAGE_DEPTH = 9.5;
/** A car called in drives down the lane when it is this close to the lane, else it is moved at once, metres. */
const DRIVE_IN_FROM = -40;
const DRIVE_IN_SIDE = 20;
/** A released car waits in its garage while a car in the lane is this far behind its box or this far past it. */
const RELEASE_BEHIND = 45;
const RELEASE_AHEAD = 10;
/** Out of the garage, onto the box and up to speed, seconds (for the session plan). */
const LANE_START_SECONDS = 4;
/** A trip through the lane that takes longer than this ends with a move to where the car was going, seconds. */
const TRIP_LIMIT = 90;
/** A standing car: no pedals (the brake at a standstill selects reverse). */
const PARKED: Readonly<CarInput> = { steer: 0, throttle: 0, brake: 0 };
/**
 * Time skip: wall-clock ms of extra steps per frame (about four pictures a second: less drawing, a faster
 * skip), first batch. Only how many steps run per frame, never what they do (sessionSim.test.ts).
 */
const SKIP_STEP_MS = 250;
const SKIP_FIRST_STEPS = 240;
/** Steps per call when the skip must finish within one picture (frozen screenshots). */
const INSTANT_CHUNK = 120 * 60;

export interface SessionRulesOptions {
  readonly kind: 'practice' | 'qualifying';
  readonly format: QualiFormat;
  readonly track: Track;
  readonly pit: PitLaneInfo;
  readonly profile: SpeedProfile;
  readonly dt: number;
  /** cars driven by a person (none in demo mode) */
  readonly humans: readonly number[];
  /** the car the camera follows */
  readonly playerId: number;
  /** stretch every session segment (1 = the standard lengths) */
  readonly scale?: number;
}

/** What a time skip runs to. */
export type SkipTarget = 'segment' | 'session' | { readonly ticks: number };

/**
 * A car on its way between garage and track through the pit lane: driving in to its box (then it is put in
 * the garage), waiting in the garage for a clear lane, or driving out from the box to the lane's end.
 */
interface LaneTrip {
  readonly kind: 'in' | 'wait' | 'out';
  readonly since: number;
}

/**
 * Practice and qualifying in the game: owns the SessionControl, puts cars in their garages and back on the
 * track when it says so, slows the computer cars on out-laps and in-laps, and runs the time skip.
 */
export class SessionRules implements GameRules {
  private control: SessionControl | null = null;
  private cars: readonly Car[] = [];
  private readonly humans: Set<number>;
  /** what the session announced since the graphics last read it */
  private readonly queue: SessionEvent[] = [];
  private snap = false;
  private skip: {
    readonly target: SkipTarget;
    readonly from: number;
    readonly until: number;
    readonly fromBreak: boolean;
  } | null = null;
  private skipSteps = SKIP_FIRST_STEPS;
  /** steps of the running skip batch still to come, and when the batch began (wall clock) */
  private batchLeft = 0;
  private batchStart = 0;
  private tick = 0;
  /** run skips inside one call (frozen pictures, which never wait for frames) */
  instant = false;
  /** the drivable pit lane (null on a track without one: cars are moved between garage and track) */
  private readonly lane: PitLane | null;
  private driver: PitDriver | null = null;
  private readonly trips = new Map<number, LaneTrip>();

  constructor(private readonly options: SessionRulesOptions) {
    this.humans = new Set(options.humans);
    this.lane = options.track.pitLane.length >= 3 ? new PitLane(options.track) : null;
  }

  /** The session, once bound to the cars. */
  get session(): SessionControl | null {
    return this.control;
  }

  get kind(): 'practice' | 'qualifying' {
    return this.options.kind;
  }

  /** Start the session with these cars (all of them go to their garages now). */
  bind(cars: readonly Car[], tick: number): SessionControl {
    const o = this.options;
    const field = cars.length;
    const estimates = this.estimates();
    this.cars = cars;
    this.tick = tick;
    this.control = new SessionControl(
      {
        segments: sessionSegments(o.kind, o.format, field, o.dt, o.scale ?? 1),
        trackLength: o.track.length,
        lineAt: 0,
        pitEntry: o.pit.entry,
        pitExit: o.pit.exit,
        dt: o.dt,
        humans: o.humans,
        estimates,
        repeatRuns: o.kind === 'practice',
        breakTicks: Math.round(SEGMENT_BREAK_SECONDS / o.dt),
      },
      cars.map((c) => c.id),
      tick,
    );
    if (this.lane) this.driver = new PitDriver(this.lane, o.profile, cars);
    this.trips.clear();
    for (const car of cars) this.toGarage(car);
    return this.control;
  }

  /** Session events since the last call (the graphics read them once a frame). */
  drain(): SessionEvent[] {
    return this.queue.splice(0);
  }

  input(car: Car, _tick: number, drive: () => CarInput | undefined): CarInput | undefined {
    const s = this.control;
    if (!s) return drive();
    const trip = this.trips.get(car.id);
    if (trip) return this.tripInput(car, trip);
    const mode = s.modeOf(car.id);
    if (mode === 'garage') return PARKED;
    const input = drive();
    if (input && this.humans.has(car.id)) return this.limited(car, input);
    if (!input || mode === 'push') return input;
    // out-lap or in-lap: the line and the braking are the driver's, the speed stays down
    const v = car.speed;
    const p = this.options.profile;
    const cap = Math.min(
      CRUISE_TOP,
      CRUISE_SHARE * Math.min(p.at(car.lapDistance), p.at(car.lapDistance + v * 0.6)),
    );
    if (v > cap)
      return {
        steer: input.steer,
        throttle: 0,
        brake: Math.max(input.brake, clamp((v - cap) * 0.08, 0, 0.6)),
      };
    return { steer: input.steer, throttle: Math.min(input.throttle, 0.7), brake: input.brake };
  }

  afterStep(cars: readonly Car[], tick: number, raceEvents: readonly RaceEvent[]): void {
    this.tick = tick;
    const s = this.control;
    if (!s) return;
    // all four wheels over the line at a marked corner: the lap does not count
    for (const e of raceEvents) if (e.type === 'trackLimits') s.deleteLap(e.carId);
    if (this.batchLeft > 0 && --this.batchLeft === 0) this.timeBatch();
    this.followTrips(cars, tick);
    for (const e of s.step(cars, tick)) {
      if (e.type === 'release' || e.type === 'park') {
        const car = cars[e.carId];
        if (car && car.id === e.carId) {
          if (e.type === 'release') this.release(car, tick);
          else this.park(car, tick);
        }
      }
      this.queue.push(e);
    }
  }

  /** Where a car is in the pit lane (null without a lane). */
  private laneAt(car: Car): LanePosition | null {
    return this.lane ? this.lane.locate(car.x, car.y) : null;
  }

  /** The lane metre of a car's box (its team's), and of its bay in the garage behind (team-mates side by side). */
  private boxAt(lane: PitLane, carId: number): { box: number; bay: number } {
    const box = lane.boxOf(carId).s;
    const second = Math.floor(carId / 10) % 2;
    return { box, bay: box + (second === 0 ? -BAY_LENGTH / 2 : BAY_LENGTH / 2) };
  }

  /** The session called the car in: down the lane to its box if it is near the lane, else straight in. */
  private park(car: Car, tick: number): void {
    const at = this.laneAt(car);
    const lane = this.lane;
    if (
      lane &&
      this.driver &&
      at &&
      at.s >= DRIVE_IN_FROM &&
      at.s < this.boxAt(lane, car.id).box - 10 &&
      Math.abs(at.lateral) < DRIVE_IN_SIDE
    ) {
      this.trips.set(car.id, { kind: 'in', since: tick });
      return;
    }
    this.trips.delete(car.id);
    this.toGarage(car);
  }

  /** The session sends the car out: from its garage to its box once the lane is clear, then down the lane. */
  private release(car: Car, tick: number): void {
    // every run on a new set of softs, warm from the blankets
    fitTyres(car.tyres, 'soft');
    if (!this.lane || !this.driver) {
      this.toTrack(car);
      return;
    }
    if (this.trips.get(car.id)?.kind === 'in') this.toGarage(car);
    this.trips.set(car.id, { kind: 'wait', since: tick });
  }

  /** Move the cars on lane trips along: in the garage at the box, out of the garage when clear, done at the end. */
  private followTrips(cars: readonly Car[], tick: number): void {
    const lane = this.lane;
    if (!lane) return;
    const limit = Math.round(TRIP_LIMIT / this.options.dt);
    for (const [id, trip] of this.trips) {
      const car = cars[id];
      if (!car || car.id !== id) {
        this.trips.delete(id);
        continue;
      }
      const at = lane.locate(car.x, car.y);
      const { box } = this.boxAt(lane, id);
      const late = tick - trip.since > limit;
      if (trip.kind === 'in') {
        // stopped at the box (or stuck, or past it): wheeled into the garage
        if ((Math.abs(at.s - box) < 1.5 && car.speed < 0.5) || at.s > box + 4 || late) {
          this.trips.delete(id);
          this.toGarage(car);
        }
      } else if (trip.kind === 'wait') {
        if (this.laneClear(cars, lane, id, box)) {
          const [x, y] = lane.pointAt(box, BOX_LINE);
          this.place(car, x, y, lane.headingAt(box), 0);
          // a person drives out on their own (the limiter is on in the lane); the computer is driven out
          if (this.humans.has(id)) this.trips.delete(id);
          else this.trips.set(id, { kind: 'out', since: tick });
        }
      } else if (at.s >= lane.length - 5 || (at.s > lane.limitTo && !lane.inside(at, 1)) || late)
        this.trips.delete(id);
    }
  }

  /** No other car in the lane from a little behind the box to just past it. */
  private laneClear(cars: readonly Car[], lane: PitLane, id: number, box: number): boolean {
    for (const other of cars) {
      if (other.id === id) continue;
      const at = lane.locate(other.x, other.y);
      if (Math.abs(at.lateral) > PIT_LANE_HALF + 0.5) continue;
      if (at.s > box - RELEASE_BEHIND && at.s < box + RELEASE_AHEAD) return false;
    }
    return true;
  }

  /** A car on a lane trip: the pit driver drives it (and waits in the garage while the lane is busy). */
  private tripInput(car: Car, trip: LaneTrip): CarInput {
    const lane = this.lane;
    const driver = this.driver;
    if (!lane || !driver || trip.kind === 'wait') return PARKED;
    const { box } = this.boxAt(lane, car.id);
    return trip.kind === 'in'
      ? driver.control(car, { stopAt: box, leftFrom: null })
      : driver.control(car, { stopAt: null, leftFrom: box });
  }

  /** A person's car: the limiter is on between the speed lines (the session has no speeding penalty). */
  private limited(car: Car, input: CarInput): CarInput {
    const lane = this.lane;
    if (!lane || input.limiter === true) return input;
    const at = lane.locate(car.x, car.y);
    if (!lane.inside(at, 1) || at.s < lane.limitFrom - 2 || at.s > lane.limitTo) return input;
    return { ...input, limiter: true };
  }

  takeSnap(): boolean {
    const snap = this.snap;
    this.snap = false;
    return snap;
  }

  /** Is a time skip running? */
  get skipping(): boolean {
    return this.skip !== null;
  }

  /** Share of the time skip done, 0..1. */
  get skipProgress(): number {
    const k = this.skip;
    if (!k) return 0;
    return clamp((this.tick - k.from) / Math.max(1, k.until - k.from), 0, 0.99);
  }

  /**
   * Fast-forward: to the end of the segment (flag and last laps), of the whole session, or by a number
   * of ticks. A person's car is called in first: nobody drives it while the time runs.
   */
  startSkip(target: SkipTarget): void {
    const s = this.control;
    if (!s || s.phase === 'over') return;
    for (const id of this.humans) s.callIn(id);
    const push = this.estimatePush();
    let until: number;
    if (typeof target === 'object') until = this.tick + target.ticks;
    else if (target === 'segment' && s.phase === 'break')
      until = this.tick + Math.round(s.remaining / this.options.dt);
    else {
      // to the flag, then about one lap of the last flying laps; a whole session adds the segments to come
      until = Math.max(this.tick, s.endTick) + push;
      if (target === 'session') {
        const segs = sessionSegments(
          this.options.kind,
          this.options.format,
          this.cars.length,
          this.options.dt,
          this.options.scale ?? 1,
        );
        for (let i = s.segment + 1; i < segs.length; i++)
          until +=
            (segs[i]?.ticks ?? 0) + push + Math.round(SEGMENT_BREAK_SECONDS / this.options.dt);
      }
    }
    this.skip = { target, from: this.tick, until, fromBreak: s.phase === 'break' };
    this.skipSteps = SKIP_FIRST_STEPS;
    this.batchLeft = 0;
  }

  stopSkip(): void {
    this.skip = null;
  }

  extraSteps(): number {
    const k = this.skip;
    const s = this.control;
    if (!k || !s) return 0;
    if (this.reached(k.target, k.from, k.fromBreak, s)) {
      this.skip = null;
      return 0;
    }
    if (this.instant) {
      if (typeof k.target === 'object') return Math.max(0, k.from + k.target.ticks - this.tick);
      // the estimate first, then a minute at a time until the session says it is there
      return Math.max(INSTANT_CHUNK, k.until - this.tick);
    }
    const steps =
      typeof k.target === 'object'
        ? Math.min(this.skipSteps, k.from + k.target.ticks - this.tick)
        : this.skipSteps;
    // a wall clock outside the simulation: it only decides how many steps run per frame, never what they do
    this.batchStart = performance.now();
    this.batchLeft = steps;
    return steps;
  }

  /** Size the next skip batch so that its steps take about SKIP_STEP_MS. */
  private timeBatch(): void {
    const ms = Math.max(1, performance.now() - this.batchStart);
    const factor = clamp(SKIP_STEP_MS / ms, 0.5, 2);
    this.skipSteps = Math.round(clamp(this.skipSteps * factor, 30, 20000));
  }

  private reached(
    target: SkipTarget,
    from: number,
    fromBreak: boolean,
    s: SessionControl,
  ): boolean {
    if (typeof target === 'object') return this.tick >= from + target.ticks;
    if (s.phase === 'over') return true;
    // a skip begun in a break runs to the next segment's start; one begun in a segment, to the break
    if (target === 'segment') return fromBreak ? s.phase === 'running' : s.phase === 'break';
    return false;
  }

  private estimatePush(): number {
    const o = this.options;
    return Math.round(
      lapEstimates(o.profile.speeds, o.track.step, o.pit.exit, o.pit.entry).push / o.dt,
    );
  }

  /**
   * Lap time estimates for the plan. With a drivable lane the out-lap begins in the garage (the lane at the
   * limit from the first box, a few seconds to get going) and the in-lap ends at the last box.
   */
  private estimates(): LapEstimates {
    const o = this.options;
    const est = lapEstimates(o.profile.speeds, o.track.step, o.pit.exit, o.pit.entry);
    const lane = this.lane;
    if (!lane) return est;
    const first = lane.boxes[0]?.s ?? 0;
    const last = lane.boxes[lane.boxes.length - 1]?.s ?? 0;
    return {
      push: est.push,
      out: est.out + (lane.length - first) / PIT_CRUISE + LANE_START_SECONDS,
      inLap: est.inLap + last / PIT_CRUISE,
    };
  }

  /** Without a drivable lane: lap metre of a car's garage, team-mates side by side, in team order. */
  garageAt(carId: number): number {
    const team = carId % 10;
    const second = Math.floor(carId / 10) % 2;
    const slot = team * 2 + second + Math.floor(carId / 20) * 20;
    return this.options.track.wrap(
      this.options.pit.wallFrom + GARAGE_FIRST + slot * GARAGE_SPACING,
    );
  }

  /** Into the garage behind the team's box, nose to the lane (or, without a lane, beside the pit wall). */
  private toGarage(car: Car): void {
    const o = this.options;
    const lane = this.lane;
    if (lane) {
      const { bay } = this.boxAt(lane, car.id);
      const [x, y] = lane.pointAt(bay, -GARAGE_DEPTH);
      this.place(car, x, y, lane.headingAt(bay) + Math.PI / 2, 0);
      return;
    }
    const d = this.garageAt(car.id);
    const [x, y] = o.track.pointBeside(d, -(o.pit.offset + GARAGE_SIDE));
    this.place(car, x, y, o.track.headingAt(d), 0);
  }

  /** Without a drivable lane: straight onto the track past the pit exit. */
  private toTrack(car: Car): void {
    const o = this.options;
    const d = o.track.wrap(o.pit.exit + EXIT_AHEAD);
    const [x, y] = o.track.pointBeside(d, -(o.track.widthAt(d) / 2 - EXIT_EDGE));
    this.place(car, x, y, o.track.headingAt(d), EXIT_SPEED);
  }

  /** Move a car to a point and heading, rolling at `speed`. */
  private place(car: Car, x: number, y: number, h: number, speed: number): void {
    const track = this.options.track;
    car.place(x, y, h);
    car.vx = Math.cos(h) * speed;
    car.vy = Math.sin(h) * speed;
    car.forwardSpeed = speed;
    car.throttle = car.brake = car.brakeBite = car.tow = 0;
    const p = track.locate(x, y);
    car.lapDistance = p.d;
    car.trackIndex = p.index;
    car.trackOffset = p.offset;
    if (car.id === this.options.playerId) this.snap = true;
  }
}
