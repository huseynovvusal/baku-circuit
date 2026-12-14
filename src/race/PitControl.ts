import { clamp } from '@/core/math';
import type { Car } from '@/sim/Car';
import { PIT_SPEED_LIMIT } from '@/sim/PitLimiter';
import type { CarInput } from '@/sim/types';
import { BOX_LINE, PIT_TEAMS, QUEUE_GAP, type PitLane } from '@/world/PitLane';
import {
  EXIT_LINE_PENALTY,
  SERVE_WITHIN_LAPS,
  SPEEDING_PENALTY,
  SPEEDING_TOLERANCE_KMH,
  STOP_GO_SECONDS,
  STOP_SECONDS,
  compoundOfCode,
  type Compound,
  type PitPenaltyKind,
  type PitStrategy,
} from './PitTypes';
import type { RaceEvent } from './RaceControl';

/**
 * track: not in the pit lane. lane: in the lane, moving (in, through, or out after a stop). box: standing in
 * the box (crew at work, or a penalty being served).
 */
export type PitPhase = 'track' | 'lane' | 'box';

/** What the pit lane announces. `tick` is the simulation tick after the step that made it happen. */
export type PitEvent =
  | {
      readonly type: 'pitEntry';
      readonly carId: number;
      readonly stop: boolean;
      readonly tick: number;
    }
  | {
      /** the car stands in its box: held for `seconds` (penalty first, then the work) */
      readonly type: 'pitStop';
      readonly carId: number;
      readonly seconds: number;
      /** time penalty served during the hold, seconds */
      readonly served: number;
      /** tyres fitted; null for a stop-go (no work allowed) */
      readonly compound: Compound | null;
      readonly tick: number;
    }
  | { readonly type: 'pitRelease'; readonly carId: number; readonly tick: number }
  | {
      readonly type: 'pitExit';
      readonly carId: number;
      readonly stopped: boolean;
      /** seconds from the entry to the exit */
      readonly laneTime: number;
      readonly tick: number;
    }
  | {
      readonly type: 'pitSpeeding';
      readonly carId: number;
      readonly kmh: number;
      readonly tick: number;
    }
  | {
      /** a car leaving the lane crossed the pit exit line (time penalty via race control) */
      readonly type: 'pitExitLine';
      readonly carId: number;
      readonly tick: number;
    }
  | {
      readonly type: 'pitPenalty';
      readonly carId: number;
      readonly kind: PitPenaltyKind;
      readonly tick: number;
    }
  | {
      readonly type: 'penaltyServed';
      readonly carId: number;
      readonly kind: PitPenaltyKind | 'time';
      readonly seconds: number;
      readonly tick: number;
    }
  | { readonly type: 'blackFlag'; readonly carId: number; readonly tick: number };

/** The race rules PitControl talks to (RaceControl in the game). */
export interface PitRace {
  standingOf(carId: number): { readonly laps: number } | null;
  addPenalty(carId: number, seconds: number, reason?: 'pitSpeeding' | 'pitExitLine'): void;
  /** Take up to `seconds` of a car's time penalties off its total (served at a stop); returns what was taken. */
  servePenalty(carId: number, seconds: number): number;
  retire(carId: number): void;
}

export interface PitConfig {
  readonly lane: PitLane;
  /** seconds per simulation tick */
  readonly dt: number;
  readonly race?: PitRace | null;
  /** what each car is fitted at a stop; fresh mediums when left out */
  readonly strategy?: PitStrategy | null;
  /** cars that get the driving aids: the limiter switches itself on in the lane, brakes for the speed line */
  readonly assisted?: readonly number[];
  /** after this long waiting for a clear fast lane the released car needs only FORCED_BEHIND behind it, seconds */
  readonly maxReleaseWait?: number;
}

/**
 * Release only with no moving car in the fast lane this far behind the box (the released car needs about two
 * seconds to pull out) or just ahead of it, metres.
 */
const RELEASE_BEHIND = 45;
const RELEASE_AHEAD = 4;
/** ... nor a car still to stop in its box this far ahead (it slows and turns across), metres. */
const RELEASE_AHEAD_SLOW = 40;
/**
 * After the longest wait (a train of cars in the lane) the gap behind may be this short, metres, but never
 * less than RELEASE_TIME seconds of the coming car's travel (pulling out takes about that long).
 */
const FORCED_BEHIND = 22;
const RELEASE_TIME = 2.1;
/** A car counts as standing in its box within this distance of the stop point, metres, and below this speed. */
export const BOX_TOLERANCE = 1;
export const BOX_SPEED = 0.5;
/** A car counts as in the lane within this many metres beyond the lane's half width. */
const LANE_MARGIN = 0.8;
/** Braking the assist plans for down to the limit at the speed line, m/s^2, and the margin kept under it. */
const ASSIST_DECEL = 20;
const ASSIST_UNDER = 0.8;

interface PitCar {
  readonly carId: number;
  readonly team: number;
  phase: PitPhase;
  /** lane position (NaN on the track) and the lane sample hint */
  s: number;
  lateral: number;
  /** m/s, as of the last step */
  speed: number;
  hint: number | undefined;
  /** this visit stops in the box, and the stop is done */
  stop: boolean;
  stopped: boolean;
  /** tick the car may leave the box (work and penalty done) */
  doneTick: number;
  entryTick: number;
  speeding: boolean;
  /** crossed the exit line this visit */
  crossedExit: boolean;
  stops: number;
  /** what the driver last asked for, and the set it asked for (CarInput.tyre), if any */
  wants: boolean;
  tyre: Compound | null;
  /** time penalties given since the last stop, seconds (served at the next stop) */
  owed: number;
  /** drive-through / stop-go to serve, with the lap (laps completed) they were given on */
  readonly pending: { kind: PitPenaltyKind; lap: number }[];
  /** the stop-go being served in the box now */
  servingStopGo: boolean;
  out: boolean;
}

/**
 * The pit lane rules as lockstep state: who is in the lane, the speed limit check, stops in the team box
 * (2.4 s of work, time penalties served first, team-mates double-stacked), safe release, drive-through and
 * stop-go penalties and the black flag for one not served. Stepped once after every simulation step with
 * the cars and the inputs of that step; it reads car positions and inputs only and uses no clock or
 * randomness, so every machine of a multiplayer race agrees. The pit request and the limiter are inputs
 * (CarInput.pit, CarInput.limiter); the release is automatic.
 */
export class PitControl {
  private readonly lane: PitLane;
  private readonly dt: number;
  private readonly race: PitRace | null;
  private readonly strategy: PitStrategy | null;
  private readonly assisted: Set<number>;
  private readonly maxWaitTicks: number;
  private readonly byId = new Map<number, PitCar>();
  private readonly list: PitCar[] = [];
  private readonly pendingEvents: PitEvent[] = [];
  /** the lane counts as entered from here (the lane is off the track) to here (it rejoins), metres along it */
  readonly commitFrom: number;
  readonly commitTo: number;

  constructor(config: PitConfig, cars: readonly Car[]) {
    this.lane = config.lane;
    this.dt = config.dt;
    this.race = config.race ?? null;
    this.strategy = config.strategy ?? null;
    this.assisted = new Set(config.assisted ?? []);
    this.maxWaitTicks = Math.round((config.maxReleaseWait ?? 6) / config.dt);
    for (const car of cars) {
      const p: PitCar = {
        carId: car.id,
        team: car.id % PIT_TEAMS,
        phase: 'track',
        s: NaN,
        lateral: 0,
        speed: 0,
        hint: undefined,
        stop: false,
        stopped: false,
        doneTick: 0,
        entryTick: 0,
        speeding: false,
        crossedExit: false,
        stops: 0,
        wants: false,
        tyre: null,
        owed: 0,
        pending: [],
        servingStopGo: false,
        out: false,
      };
      this.byId.set(car.id, p);
      this.list.push(p);
    }
    // the lane is entered where its centre is beyond the track barrier, and left where it comes back
    const lane = this.lane;
    let from = lane.limitFrom;
    let to = lane.limitTo;
    for (let i = 0; i < lane.points.length; i++) {
      const s = lane.cum[i] ?? 0;
      if (lane.leftOfTrackAt(s) >= 8.5) {
        from = Math.min(from, s);
        to = Math.max(to, s);
      }
    }
    this.commitFrom = from;
    this.commitTo = to;
  }

  phaseOf(carId: number): PitPhase {
    return this.byId.get(carId)?.phase ?? 'track';
  }

  /** Lane position of a car in the lane (s and lateral), or null on the track. */
  positionOf(carId: number): { readonly s: number; readonly lateral: number } | null {
    const p = this.byId.get(carId);
    if (!p || p.phase === 'track') return null;
    return { s: p.s, lateral: p.lateral };
  }

  /** Stops made so far. */
  stopsOf(carId: number): number {
    return this.byId.get(carId)?.stops ?? 0;
  }

  /** The set the car's driver asked for in the latest step (CarInput.tyre); null: none asked for. */
  tyreWanted(carId: number): Compound | null {
    return this.byId.get(carId)?.tyre ?? null;
  }

  /** Is a car on its way to a stop this visit (or wanting one next time through)? */
  boxing(carId: number): boolean {
    const p = this.byId.get(carId);
    if (!p) return false;
    return p.phase === 'track' ? p.wants || this.mustStop(p) : p.stop && !p.stopped;
  }

  /** Has the car stopped this visit (released or still standing)? */
  stoppedThisVisit(carId: number): boolean {
    const p = this.byId.get(carId);
    return p !== undefined && p.phase !== 'track' && (p.stopped || p.phase === 'box');
  }

  /** Seconds the car still has to stand in its box (0 when not in the box). */
  holdLeft(carId: number, tick: number): number {
    const p = this.byId.get(carId);
    if (!p || p.phase !== 'box') return 0;
    return Math.max(0, (p.doneTick - tick) * this.dt);
  }

  /** Penalties to serve in the lane (drive-through, stop-go), oldest first. */
  pendingPenalties(carId: number): readonly PitPenaltyKind[] {
    return this.byId.get(carId)?.pending.map((p) => p.kind) ?? [];
  }

  /** Time penalties that will be served at the car's next stop, seconds. */
  owedSeconds(carId: number): number {
    return this.byId.get(carId)?.owed ?? 0;
  }

  /**
   * Where the car should stop this visit, metres along the lane: its team's box, or the waiting spot behind it
   * while the team-mate is in the box. Null when the car does not stop (or has stopped already).
   */
  stopTarget(carId: number): number | null {
    const p = this.byId.get(carId);
    if (!p || p.stopped) return null;
    const stopping = p.phase === 'track' ? p.wants || this.mustStop(p) : p.stop;
    if (!stopping) return null;
    const box = this.lane.boxOf(p.team).s;
    return this.boxTaken(p) ? box - QUEUE_GAP : box;
  }

  /** Give a car a drive-through or a stop-go (stewards). Announced with the next step. */
  addPenalty(carId: number, kind: PitPenaltyKind): void {
    const p = this.byId.get(carId);
    if (!p) return;
    p.pending.push({ kind, lap: this.lapsOf(carId) });
    this.pendingEvents.push({ type: 'pitPenalty', carId, kind, tick: -1 });
  }

  /**
   * The pit rules applied to what a driver asks: no pedals while standing in the box; for assisted cars the
   * limiter on in the lane and braking down to the limit before the speed line. Pure in the pit state and the
   * car (lockstep). Returns the input itself when nothing changes.
   */
  filter(car: Car, input: CarInput): CarInput {
    const p = this.byId.get(car.id);
    if (!p) return input;
    if (p.phase === 'box') return { steer: 0, throttle: 0, brake: 0, limiter: true };
    if (!this.assisted.has(car.id)) return input;
    const lane = this.lane;
    let s = p.s;
    let inLane = p.phase === 'lane';
    if (!inLane && (input.pit === true || this.mustStop(p))) {
      // heading for the lane: from its first metres on, the assist plans the braking
      const at = lane.locate(car.x, car.y, p.hint);
      if (lane.inside(at, LANE_MARGIN) && at.s > 0) {
        s = at.s;
        inLane = true;
      }
    }
    if (!inLane || s > lane.limitTo) return input;
    const limit = PIT_SPEED_LIMIT - ASSIST_UNDER;
    const left = Math.max(0, lane.limitFrom - s);
    const allowed = Math.sqrt(limit * limit + 2 * ASSIST_DECEL * left);
    const v = car.forwardSpeed;
    if (v > allowed) {
      const brake = Math.max(input.brake, clamp((v - allowed) * 0.25 + 0.3, 0, 1));
      return { ...input, throttle: 0, brake, limiter: true };
    }
    return input.limiter === true ? input : { ...input, limiter: true };
  }

  /** Events since the last call that were made outside a step (penalties given by the stewards). */
  private takePending(tick: number): PitEvent[] {
    return this.pendingEvents.splice(0).map((e) => ({ ...e, tick }));
  }

  /**
   * Follow the cars after one simulation step. `inputs[i]` is what drove `cars[i]` in it, `raceEvents` what race
   * control announced in it (time penalties are served at the next stop).
   */
  step(
    cars: readonly Car[],
    inputs: readonly (CarInput | undefined)[],
    tick: number,
    raceEvents: readonly RaceEvent[] = [],
  ): PitEvent[] {
    const events = this.takePending(tick);
    for (const e of raceEvents)
      if (e.type === 'penalty') {
        const p = this.byId.get(e.carId);
        if (p) p.owed += e.seconds;
      }
    cars.forEach((car, i) => {
      const p = this.byId.get(car.id);
      if (!p || p.out) return;
      const input = inputs[i] ?? inputs[car.id];
      p.wants = input?.pit === true;
      p.tyre = compoundOfCode(input?.tyre);
      this.follow(p, car, tick, events);
    });
    this.blackFlags(tick, events);
    return events;
  }

  private follow(p: PitCar, car: Car, tick: number, events: PitEvent[]): void {
    const lane = this.lane;
    const at = lane.locate(car.x, car.y, p.hint);
    p.hint = at.index;
    p.speed = car.speed;
    const inside = lane.inside(at, LANE_MARGIN);
    if (p.phase === 'track') {
      if (!inside || at.s < this.commitFrom || at.s > this.commitTo) return;
      p.phase = 'lane';
      p.s = at.s;
      p.lateral = at.lateral;
      p.stop = p.wants || this.mustStop(p);
      p.stopped = false;
      p.speeding = false;
      p.crossedExit = false;
      p.entryTick = tick;
      events.push({ type: 'pitEntry', carId: p.carId, stop: p.stop, tick });
      return;
    }
    p.s = at.s;
    p.lateral = at.lateral;
    const v = car.speed;
    // the speed limit between the lines
    if (
      !p.speeding &&
      lane.inLimitZone(at.s) &&
      v * 3.6 > PIT_SPEED_LIMIT * 3.6 + SPEEDING_TOLERANCE_KMH
    ) {
      p.speeding = true;
      events.push({ type: 'pitSpeeding', carId: p.carId, kmh: v * 3.6, tick });
      this.race?.addPenalty(p.carId, SPEEDING_PENALTY, 'pitSpeeding');
    }
    if (p.phase === 'box') {
      const waited = tick - p.doneTick > this.maxWaitTicks;
      if (tick >= p.doneTick && this.releaseClear(p, waited ? FORCED_BEHIND : RELEASE_BEHIND)) {
        p.phase = 'lane';
        p.stopped = true;
        events.push({ type: 'pitRelease', carId: p.carId, tick });
      }
      return;
    }
    if (p.stop && !p.stopped) {
      const box = lane.boxOf(p.team).s;
      if (
        !this.boxTaken(p) &&
        Math.abs(at.s - box) <= BOX_TOLERANCE &&
        Math.abs(at.lateral - BOX_LINE) <= 1.5 &&
        v < BOX_SPEED
      ) {
        this.startStop(p, car, tick, events);
        return;
      }
    }
    // the exit line: a car on its way out keeps to the pit side of it until it ends
    if (
      !p.crossedExit &&
      at.s > lane.limitTo &&
      at.s <= lane.exitLineTo &&
      at.lateral > lane.lineLateralAt(at.s)
    ) {
      p.crossedExit = true;
      events.push({ type: 'pitExitLine', carId: p.carId, tick });
      this.race?.addPenalty(p.carId, EXIT_LINE_PENALTY, 'pitExitLine');
    }
    // out of the lane: past its end, or back onto the track after the exit commit point
    if (
      at.s > lane.length ||
      (!inside && at.s > this.commitTo) ||
      (!inside && at.s < this.commitFrom)
    )
      this.leave(p, tick, events);
  }

  private startStop(p: PitCar, car: Car, tick: number, events: PitEvent[]): void {
    p.phase = 'box';
    car.vx = car.vy = car.forwardSpeed = car.sideSpeed = car.yawRate = 0;
    const stopGo = p.pending.findIndex((q) => q.kind === 'stopGo');
    let seconds: number;
    let served = 0;
    let compound: Compound | null = null;
    if (stopGo >= 0) {
      // a stop-go: held, no work
      p.pending.splice(stopGo, 1);
      p.servingStopGo = true;
      seconds = STOP_GO_SECONDS;
      events.push({
        type: 'penaltyServed',
        carId: p.carId,
        kind: 'stopGo',
        seconds: STOP_GO_SECONDS,
        tick,
      });
    } else {
      p.servingStopGo = false;
      // time penalties first (nobody may touch the car), then the work
      if (p.owed > 0) {
        served = this.race ? this.race.servePenalty(p.carId, p.owed) : p.owed;
        p.owed = 0;
        if (served > 0)
          events.push({
            type: 'penaltyServed',
            carId: p.carId,
            kind: 'time',
            seconds: served,
            tick,
          });
      }
      seconds = served + STOP_SECONDS;
      compound = p.tyre ?? this.strategy?.nextCompound(p.carId) ?? 'medium';
      p.stops++;
    }
    p.doneTick = tick + Math.round(seconds / this.dt);
    events.push({ type: 'pitStop', carId: p.carId, seconds, served, compound, tick });
  }

  private leave(p: PitCar, tick: number, events: PitEvent[]): void {
    const passedLimit = p.s >= this.lane.limitTo || p.s > this.lane.length;
    // a drive-through is served by driving the lane without stopping
    if (!p.stop && passedLimit) {
      const dt = p.pending.findIndex((q) => q.kind === 'driveThrough');
      if (dt >= 0) {
        p.pending.splice(dt, 1);
        events.push({
          type: 'penaltyServed',
          carId: p.carId,
          kind: 'driveThrough',
          seconds: 0,
          tick,
        });
      }
    }
    events.push({
      type: 'pitExit',
      carId: p.carId,
      stopped: p.stopped,
      laneTime: (tick - p.entryTick) * this.dt,
      tick,
    });
    p.phase = 'track';
    p.s = NaN;
    p.stop = false;
    p.stopped = false;
  }

  /** Drive-throughs and stop-gos not served within SERVE_WITHIN_LAPS laps: black flag. */
  private blackFlags(tick: number, events: PitEvent[]): void {
    if (!this.race) return;
    for (const p of this.list) {
      if (p.out || p.pending.length === 0 || p.phase !== 'track') continue;
      const laps = this.lapsOf(p.carId);
      if (p.pending.some((q) => laps - q.lap >= SERVE_WITHIN_LAPS)) {
        p.out = true;
        this.race.retire(p.carId);
        events.push({ type: 'blackFlag', carId: p.carId, tick });
      }
    }
  }

  private mustStop(p: PitCar): boolean {
    return p.pending.some((q) => q.kind === 'stopGo');
  }

  /** The team-mate stands in the box (or is stopping there right now). */
  private boxTaken(p: PitCar): boolean {
    for (const q of this.list) if (q !== p && q.team === p.team && q.phase === 'box') return true;
    return false;
  }

  /** No moving car in the fast lane close behind the box (or just ahead of it). */
  private releaseClear(p: PitCar, behind: number): boolean {
    const box = this.lane.boxOf(p.team).s;
    for (const q of this.list) {
      if (q === p || q.phase !== 'lane') continue;
      // in the fast lane, or pulling out of a box behind into it
      const reach = Math.max(behind, q.speed * RELEASE_TIME);
      const near = q.s > box - reach && q.s < box + RELEASE_AHEAD;
      if (near && (q.lateral > BOX_LINE + 2 || q.stopped)) return false;
      // a car just ahead on its way into its own box slows and turns across the released car's path
      if (q.stop && !q.stopped && q.s >= box + RELEASE_AHEAD && q.s < box + RELEASE_AHEAD_SLOW)
        return false;
    }
    return true;
  }

  private lapsOf(carId: number): number {
    return this.race?.standingOf(carId)?.laps ?? 0;
  }
}
