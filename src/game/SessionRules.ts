import { fitTyres } from '@/sim/Tyres';
import type { SpeedProfile } from '@/ai/SpeedProfile';
import { clamp } from '@/core/math';
import { sessionSegments, SEGMENT_BREAK_SECONDS, type QualiFormat } from '@/race/Session';
import { SessionControl, type SessionEvent } from '@/race/SessionControl';
import { CRUISE_SHARE, CRUISE_TOP, lapEstimates } from '@/race/SessionPlan';
import type { Car } from '@/sim/Car';
import type { RaceEvent } from '@/race/RaceControl';
import type { CarInput } from '@/sim/types';
import type { Track } from '@/world/track';
import type { PitLaneInfo } from '@/world/types';
import type { GameRules } from './GameRules';

/** Garage spots: the first this far past the start of the pit wall, then one per car, metres. */
const GARAGE_FIRST = 20;
const GARAGE_SPACING = 12;
/** Parked cars stand this far beyond the pit lane centre line, on the garage side, metres. */
const GARAGE_SIDE = 2.5;
/** A released car joins the track this far past the pit exit, this far in from the left edge, this fast. */
const EXIT_AHEAD = 5;
const EXIT_EDGE = 1.8;
const EXIT_SPEED = 20;
/** A standing car: no pedals (the brake at a standstill selects reverse). */
const PARKED: Readonly<CarInput> = { steer: 0, throttle: 0, brake: 0 };
/** Time skip: wall-clock ms of extra steps per frame (about ten pictures a second), first batch. */
const SKIP_STEP_MS = 90;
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

  constructor(private readonly options: SessionRulesOptions) {
    this.humans = new Set(options.humans);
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
    const estimates = lapEstimates(o.profile.speeds, o.track.step, o.pit.exit, o.pit.entry);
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
    const mode = s.modeOf(car.id);
    if (mode === 'garage') return PARKED;
    const input = drive();
    if (!input || mode === 'push' || this.humans.has(car.id)) return input;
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
    for (const e of s.step(cars, tick)) {
      if (e.type === 'release' || e.type === 'park') {
        const car = cars[e.carId];
        if (car && car.id === e.carId) {
          if (e.type === 'release') this.toTrack(car);
          else this.toGarage(car);
        }
      }
      this.queue.push(e);
    }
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

  /** Lap metre of a car's garage: team-mates side by side, in team order down the pit wall. */
  garageAt(carId: number): number {
    const team = carId % 10;
    const second = Math.floor(carId / 10) % 2;
    const slot = team * 2 + second + Math.floor(carId / 20) * 20;
    return this.options.track.wrap(
      this.options.pit.wallFrom + GARAGE_FIRST + slot * GARAGE_SPACING,
    );
  }

  private toGarage(car: Car): void {
    const o = this.options;
    const d = this.garageAt(car.id);
    this.put(car, d, -(o.pit.offset + GARAGE_SIDE), 0);
  }

  private toTrack(car: Car): void {
    const o = this.options;
    const d = o.track.wrap(o.pit.exit + EXIT_AHEAD);
    this.put(car, d, -(o.track.widthAt(d) / 2 - EXIT_EDGE), EXIT_SPEED);
    // every run on a new set of softs, warm from the blankets
    fitTyres(car.tyres, 'soft');
  }

  /** Move a car to a lap metre and offset, pointing along the lap, rolling at `speed`. */
  private put(car: Car, d: number, offset: number, speed: number): void {
    const track = this.options.track;
    const [x, y] = track.pointBeside(d, offset);
    const h = track.headingAt(d);
    car.place(x, y, h);
    car.vx = Math.cos(h) * speed;
    car.vy = Math.sin(h) * speed;
    car.forwardSpeed = speed;
    car.throttle = car.brake = car.brakeBite = car.tow = 0;
    const p = track.locate(x, y, Math.round(d / track.step) % track.points.length);
    car.lapDistance = p.d;
    car.trackIndex = p.index;
    car.trackOffset = p.offset;
    if (car.id === this.options.playerId) this.snap = true;
  }
}
