import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent } from '@/sim/types';
import {
  classify,
  lapTimes,
  type CarRecord,
  type CarStatus,
  type ResultRow,
} from './classification';
import {
  Neutralisation,
  type FlagEvent,
  type NeutralConfig,
  type RestartKind,
} from './Neutralisation';
import type { StartLights } from './StartLights';
import type { LimitsCheck } from './TrackLimits';

/**
 * formation: the formation lap, from the green lights until every car stands in its box again; grid: cars
 * wait in their boxes before the first red light; lights: the five lights run; racing: from lights out;
 * finishing: the leader has taken the chequered flag and the others finish their lap; classified: results
 * are final.
 */
export type RacePhase = 'formation' | 'grid' | 'lights' | 'racing' | 'finishing' | 'classified';

export type PenaltyReason =
  | 'jumpStart'
  | 'trackLimits'
  | 'stewards'
  | 'pitSpeeding'
  /** crossing the pit exit line on the way out of the pit lane */
  | 'pitExitLine'
  /** overtaking under a yellow flag */
  | 'yellowFlag'
  /** overtaking under the VSC, behind the safety car or under the red flag */
  | 'safetyCar'
  /** a dry race finished without running two different dry compounds */
  | 'compoundRule'
  /** overtaking on the formation lap and not giving the place back */
  | 'formationPass';

/** What race control announces. `tick` is the simulation tick after the step that made it happen. */
export type RaceEvent =
  /** the green lights: the formation lap starts */
  | { readonly type: 'formation'; readonly tick: number }
  /** every car is back in its box (or the wait is over): the red lights follow */
  | { readonly type: 'gridReady'; readonly tick: number }
  | { readonly type: 'lightsOut'; readonly tick: number }
  | {
      readonly type: 'lap';
      readonly carId: number;
      /** laps completed */
      readonly lap: number;
      /** race time of the crossing, seconds from lights out */
      readonly time: number;
      readonly tick: number;
    }
  | { readonly type: 'chequered'; readonly carId: number; readonly tick: number }
  | {
      readonly type: 'finished';
      readonly carId: number;
      /** provisional place at the flag, before time penalties */
      readonly position: number;
      readonly tick: number;
    }
  | {
      readonly type: 'penalty';
      readonly carId: number;
      readonly seconds: number;
      readonly reason: PenaltyReason;
      readonly tick: number;
    }
  | {
      /** all four wheels beyond the white line at a marked corner: the lap time is deleted */
      readonly type: 'trackLimits';
      readonly carId: number;
      /** 'T1' */
      readonly corner: string;
      /** offences so far, this one included: 1..LIMIT_WARNINGS are warnings */
      readonly count: number;
      /** the lap whose time is deleted, 1-based */
      readonly lap: number;
      readonly tick: number;
    }
  | {
      /** a new fastest lap of the race (deleted laps and laps under neutralisation do not count) */
      readonly type: 'fastestLap';
      readonly carId: number;
      readonly lap: number;
      /** seconds */
      readonly time: number;
      readonly tick: number;
    }
  | { readonly type: 'retired'; readonly carId: number; readonly tick: number }
  | { readonly type: 'classified'; readonly tick: number }
  /** flags, VSC, safety car, red flag (see Neutralisation.ts) */
  | FlagEvent;

export interface RaceConfig {
  /** race distance in laps */
  readonly laps: number;
  /** lap length, metres */
  readonly trackLength: number;
  /** lap metre of the start/finish line: 0 on the real grid */
  readonly lineAt: number;
  /** seconds per simulation tick */
  readonly dt: number;
  /** the start sequence; null: the race is on from the first tick */
  readonly lights: StartLights | null;
  /** a car that creeps this far forward from its box before lights out has jumped the start, metres */
  readonly jumpThreshold?: number;
  /** time penalty for a jump start, seconds */
  readonly jumpPenalty?: number;
  /**
   * a formation lap before the start: green lights, one lap in grid order at FORMATION_SPEED, every car
   * back in its box, then the red lights. Needs `lights`.
   */
  readonly formation?: boolean;
  /** track limits at the marked corners; null or left out: not policed */
  readonly limits?: LimitsCheck | null;
  /** points for first, second, ...; left out: the Grand Prix table (a sprint passes SPRINT_POINTS) */
  readonly points?: readonly number[];
  /** flags, VSC, safety car and red flag; null or left out: the race is never neutralised */
  readonly neutral?: NeutralConfig | null;
}

/** A car's place in the running order. */
export interface Standing {
  readonly carId: number;
  /** 1 = leader */
  readonly position: number;
  /** laps completed */
  readonly laps: number;
  /** the lap being driven, 1-based, never more than the race distance */
  readonly lap: number;
  /** race distance covered, metres (frozen at the flag) */
  readonly progress: number;
  readonly status: CarStatus;
  /** time penalties collected so far, seconds */
  readonly penalty: number;
}

export const JUMP_THRESHOLD = 0.5;
export const JUMP_PENALTY = 5;
/** Cars wait this long in their boxes before the green lights of the formation lap, seconds. */
export const FORMATION_GREEN_AT = 1;
/** The green lights stay on this long, seconds. */
export const GREEN_SECONDS = 5;
/** Speed cap on the formation lap, m/s (288 km/h). */
export const FORMATION_SPEED = 80;
/** A car counts as parked within this many metres of its box centre and below PARKED_SPEED. */
export const PARK_TOLERANCE = 1;
export const PARKED_SPEED = 0.3;
/** After the first car parks the others have this long before the red lights start anyway, seconds. */
export const FORMATION_WAIT = 90;
/** No overtaking on the formation lap: a car this close behind the car ahead in grid order gets no throttle. */
export const FORMATION_CLOSE = 9;
/**
 * Formation lap: a car that passes a car that started ahead of it on the grid must give the place back
 * within this long, or it is penalised (FORMATION_PASS_PENALTY seconds). Regaining one's own slot is free.
 */
export const FORMATION_GIVE_BACK = 8;
export const FORMATION_PASS_PENALTY = 5;
/** Standing restart: a car takes the grid box up the road, or one at most this far behind it, metres. */
const RESTART_REACH = 30;
/**
 * Lining up for a standing restart: a car with a car that starts ahead of it on the grid this far behind it on
 * the road (a lapped car in the queue) makes way, metres.
 */
const YIELD_REACH = 450;
/** Passing a car slower than this (delayed off the grid, stopped) on the formation lap is allowed, m/s. */
export const FORMATION_DELAYED = 6;
/** Track-limits offences that are only warnings; the next one costs LIMITS_PENALTY. */
export const LIMIT_WARNINGS = 3;
export const LIMITS_PENALTY = 5;
/** After the first penalty, every this many further offences cost another LIMITS_PENALTY. */
const LIMITS_REPEAT = 2;
/** After the winner's flag the results close at the latest this many of the winner's average laps later. */
const CLOSE_LAPS = 1.5;
const CLOSE_MIN_SECONDS = 30;

interface Runner {
  readonly carId: number;
  /** race distance from the line, metres: negative on the grid, one lap per track length */
  progress: number;
  last: number;
  /** progress in the box: where the car stands at the start */
  grid: number;
  laps: number;
  readonly lineTimes: number[];
  penalty: number;
  jumped: boolean;
  status: CarStatus;
  /** tick of the flag, for the order among finished cars */
  finishTick: number;
  finishTime: number;
  /** track-limits offences, and the laps whose times were deleted (1-based) */
  offences: number;
  readonly deleted: number[];
  /** the last offence, so one excursion counts once: zone and lap */
  lastOffence: string;
  /** standing in its box after the formation lap */
  parked: boolean;
  /** the lap being driven saw the VSC, the safety car, the red flag or a standing restart */
  neutral: boolean;
  /** laps driven under neutralisation (1-based): never the fastest lap, never a best */
  readonly neutralLaps: number[];
  /** the car that starts one place ahead on the grid; null on pole */
  ahead: Runner | null;
  /** place on the grid, 0 = pole */
  place: number;
}

/** A pass on the formation lap of a car that started ahead: `since` the tick it happened. */
interface FormationPass {
  readonly since: number;
  /** the passed car was delayed (slow or stopped): no offence */
  readonly excused: boolean;
  /** the penalty was given */
  penalised: boolean;
}

/**
 * The race rules as lockstep state: start phases, jump starts, laps, chequered flag, finish and
 * classification. Stepped once after every simulation step with the cars and the simulation tick; it reads
 * car positions only, uses no clock and no randomness (the lights hold comes from the seeded StartLights),
 * so every machine that runs the same simulation gets the same race.
 */
export class RaceControl {
  readonly laps: number;
  private readonly length: number;
  private readonly dt: number;
  private lightsNow: StartLights | null;
  /** the lights sequence to use once the formation lap is over */
  private readonly pendingLights: StartLights | null;
  private readonly limits: LimitsCheck | null;
  private readonly points: readonly number[] | undefined;
  /** formation lap: tick of the green lights; null without a formation lap */
  private readonly greenTick: number | null;
  /** tick every car stood in its box again (null while the formation lap runs), and the first car's */
  private formationEnd: number | null = null;
  private firstParked: number | null = null;
  private fastest: { carId: number; time: number } | null = null;
  /** the latest restart after a neutralisation: how and at which tick */
  private restartAt: { readonly kind: RestartKind; readonly tick: number } | null = null;
  /**
   * A red flag's standing restart: none; forming (the field drives to its grid boxes after the lap behind
   * the safety car, with the formation lap's rules); lights (the start lights run again).
   */
  private restart: 'none' | 'forming' | 'lights' = 'none';
  /** restarts begun so far (drivers that line the field up rebuild their plan when it changes) */
  private restarts = 0;
  /** the restart grid, car ids from the front */
  private restartIds: number[] = [];
  /** the first lights out: race time counts from it, whatever restart lights follow */
  private raceZero: number | null = null;
  /** the grid boxes as race distance from the line, from the front (pole first) */
  private readonly boxes: number[];
  /** formation-lap passes of a car that started ahead, by `passer:passed` car ids */
  private readonly formationPasses = new Map<string, FormationPass>();
  /** speed of every car after the latest formation-lap step, m/s */
  private readonly speeds = new Map<number, number>();
  private readonly jumpThreshold: number;
  private readonly jumpPenalty: number;
  private readonly runners: Runner[];
  private readonly byId = new Map<number, Runner>();
  private readonly pending: RaceEvent[] = [];
  private tick: number;
  private chequerTick: number | null = null;
  private closeTick = Infinity;
  private winnerId: number | null = null;
  private final: ResultRow[] | null = null;
  private finishedCount = 0;
  /** flags and neutralisation (VSC, safety car, red flag); null when the race has none */
  readonly flags: Neutralisation | null;

  constructor(
    config: RaceConfig,
    cars: readonly Car[],
    /** simulation tick the cars stand at now */
    tick = 0,
  ) {
    this.laps = Math.max(1, Math.round(config.laps));
    this.length = config.trackLength;
    this.dt = config.dt;
    this.limits = config.limits ?? null;
    this.points = config.points;
    const formation = config.formation === true;
    this.greenTick = formation ? tick + Math.round(FORMATION_GREEN_AT / config.dt) : null;
    // with a formation lap the red lights wait until the cars are back in their boxes
    this.lightsNow = formation ? null : config.lights;
    this.pendingLights = config.lights;
    this.jumpThreshold = config.jumpThreshold ?? JUMP_THRESHOLD;
    this.jumpPenalty = config.jumpPenalty ?? JUMP_PENALTY;
    this.tick = tick;
    this.flags = config.neutral ? new Neutralisation(config.neutral, config.dt, this.length) : null;
    this.runners = [...cars]
      .sort((a, b) => a.id - b.id)
      .map((car) => {
        const p = this.signedFromLine(car.lapDistance, config.lineAt);
        return {
          carId: car.id,
          progress: p,
          last: car.lapDistance,
          grid: p,
          laps: 0,
          lineTimes: [],
          penalty: 0,
          jumped: false,
          status: 'running',
          finishTick: 0,
          finishTime: 0,
          offences: 0,
          deleted: [],
          lastOffence: '',
          parked: false,
          neutral: false,
          neutralLaps: [],
          ahead: null,
          place: 0,
        };
      });
    for (const r of this.runners) this.byId.set(r.carId, r);
    // grid order: furthest up the road first
    const grid = [...this.runners].sort((a, b) => b.grid - a.grid || a.carId - b.carId);
    grid.forEach((r, i) => {
      r.ahead = grid[i - 1] ?? null;
      r.place = i;
    });
    this.boxes = grid.map((r) => r.grid);
  }

  /**
   * The red lights as scheduled now: null while a formation lap runs (they are timed from when the last car
   * stops in its box) and in a race without a start sequence.
   */
  get lights(): StartLights | null {
    return this.lightsNow;
  }

  /** Tick of lights out; without lights the race started at the tick RaceControl was made. */
  get startTick(): number {
    if (this.lining) return Infinity;
    return this.lightsNow?.lightsOutTick ?? this.formationEnd ?? 0;
  }

  /** The formation lap is on (or about to be: cars wait for the green lights). */
  get forming(): boolean {
    return this.greenTick !== null && this.formationEnd === null;
  }

  /** The formation lap, or the field driving to its boxes for a standing restart: the formation rules. */
  private get lining(): boolean {
    return this.forming || this.restart === 'forming';
  }

  /** A red flag's standing restart is under way: the field lines up on the grid, or the lights run. */
  get restarting(): boolean {
    return this.restart !== 'none';
  }

  /** The field drives to its grid boxes for a standing restart (before the lights). */
  get liningUp(): boolean {
    return this.restart === 'forming';
  }

  /**
   * The race is neutralised: VSC, safety car or red flag, or a standing restart lining up or waiting for its
   * lights. A lap that sees any of it is no fastest lap and no best.
   */
  get neutralised(): boolean {
    return this.restart !== 'none' || (this.flags !== null && this.flags.state !== 'green');
  }

  /** The latest restart after a neutralisation (VSC, safety car, red flag), or null before the first. */
  get lastRestart(): { readonly kind: RestartKind; readonly tick: number } | null {
    return this.restartAt;
  }

  /** Standing restarts begun so far. */
  get restartCount(): number {
    return this.restarts;
  }

  /** A car's box on the restart grid, 0 = pole; null when it has none (no restart, or retired). */
  restartPlace(carId: number): number | null {
    const k = this.restartIds.indexOf(carId);
    return k < 0 ? null : k;
  }

  /**
   * Lining up for a standing restart, a car is out of grid order in front: a car that starts ahead of it
   * (by the race classification) is behind it on the road. It makes way (aside and slow) until they passed.
   */
  mustYield(carId: number): boolean {
    const r = this.byId.get(carId);
    if (!r || this.restart !== 'forming' || r.status !== 'running' || r.parked) return false;
    for (const b of this.runners) {
      if (b === r || b.place >= r.place || b.status !== 'running' || b.parked) continue;
      const gap = this.roadGap(r.progress - b.progress);
      if (gap > 0 && gap <= YIELD_REACH) return true;
    }
    return false;
  }

  /** The car one box ahead on the restart grid; null on pole. */
  restartAhead(carId: number): number | null {
    const k = this.restartIds.indexOf(carId);
    return k > 0 ? (this.restartIds[k - 1] ?? null) : null;
  }

  get phase(): RacePhase {
    if (this.final) return 'classified';
    if (this.chequerTick !== null) return 'finishing';
    if (this.forming) return 'formation';
    const lights = this.lightsNow;
    if (lights && this.tick < lights.lightsOutTick)
      return this.tick < (lights.onTicks[0] ?? 0) ? 'grid' : 'lights';
    return 'racing';
  }

  /** Must the cars stand still in the step that starts at this tick? */
  holding(tick: number): boolean {
    if (this.greenTick !== null && tick < this.greenTick) return true;
    if (this.lining) return false;
    return this.lightsNow?.holding(tick) ?? false;
  }

  /** What the start gantry shows at a tick: red lights on (0..5) and whether the green lights are on. */
  lamps(tick: number): { readonly red: number; readonly green: boolean } {
    const g = this.greenTick;
    const green = g !== null && tick >= g && tick < g + Math.round(GREEN_SECONDS / this.dt);
    return { red: this.lightsNow?.litAt(tick) ?? 0, green };
  }

  /**
   * Metres still to drive on the formation lap to the centre of the car's own box (negative: past it), or
   * null when there is no formation lap running.
   */
  formationRemaining(carId: number): number | null {
    const r = this.byId.get(carId);
    if (!r || !this.lining) return null;
    return r.grid + this.length - r.progress;
  }

  /** The car stands in its box after the formation lap. */
  parked(carId: number): boolean {
    return this.byId.get(carId)?.parked ?? false;
  }

  /**
   * The formation-lap rules applied to what a driver asks: no throttle above FORMATION_SPEED (and brakes
   * well above it), none when close behind the car ahead in grid order (no overtaking), none once parked.
   * Any other time the input passes unchanged. Pure in the race state and the car: lockstep.
   */
  limit(car: Car, input: CarInput): CarInput {
    const r = this.byId.get(car.id);
    if (!r) return input;
    if (!this.lining) {
      // flags: the delta, yellow sectors, the gap to the safety car
      const flags = this.flags;
      return flags && r.status === 'running' ? flags.limit(car, input, r.progress) : input;
    }
    const v = car.speed;
    let { throttle, brake } = input;
    const ahead = r.ahead;
    const close = ahead !== null && this.roadGap(ahead.progress - r.progress) < FORMATION_CLOSE;
    if (r.parked || v > FORMATION_SPEED || close) throttle = 0;
    if (v > FORMATION_SPEED + 4) brake = Math.max(brake, 0.4);
    return throttle === input.throttle && brake === input.brake
      ? input
      : { steer: input.steer, throttle, brake };
  }

  /** Race time at a tick, seconds from lights out (negative before). */
  raceTime(tick = this.tick): number {
    return (tick - (this.raceZero ?? this.startTick)) * this.dt;
  }

  /** The leader's lap, 1-based, at most the race distance. */
  get leaderLap(): number {
    const lead = this.standings()[0];
    return lead ? lead.lap : 1;
  }

  /** The car that took the chequered flag first, once it has. */
  get winner(): number | null {
    return this.winnerId;
  }

  /** Final results, once the phase is 'classified'. */
  get results(): readonly ResultRow[] | null {
    return this.final;
  }

  /** Provisional results at any time: the finishing order as it stands, time penalties applied. */
  provisional(): ResultRow[] {
    return (
      this.final ??
      classify(
        this.runners.map((r) => this.record(r)),
        this.points,
      )
    );
  }

  /** Running order: distance covered, finished cars in the order they took the flag, retired cars last. */
  standings(): Standing[] {
    const sorted = [...this.runners].sort((a, b) => {
      const da = a.status === 'dnf';
      const db = b.status === 'dnf';
      if (da !== db) return da ? 1 : -1;
      if (a.progress !== b.progress) return b.progress - a.progress;
      if (a.finishTime !== b.finishTime) return a.finishTime - b.finishTime;
      return a.carId - b.carId;
    });
    return sorted.map((r, i) => ({
      carId: r.carId,
      position: i + 1,
      laps: r.laps,
      lap: Math.min(this.laps, r.laps + 1),
      progress: r.progress,
      status: r.status,
      penalty: r.penalty,
    }));
  }

  standingOf(carId: number): Standing | null {
    return this.standings().find((s) => s.carId === carId) ?? null;
  }

  /** Add a time penalty (stewards' decision). Announced with the next step. */
  addPenalty(carId: number, seconds: number, reason: PenaltyReason = 'stewards'): void {
    const r = this.byId.get(carId);
    if (!r || this.final) return;
    r.penalty += seconds;
    this.pending.push({ type: 'penalty', carId, seconds, reason, tick: this.tick });
  }

  /**
   * Time penalties served at a pit stop (the car was held in its box for them): up to `seconds` come off the
   * car's total. Returns the seconds taken off.
   */
  servePenalty(carId: number, seconds: number): number {
    const r = this.byId.get(carId);
    if (!r || this.final) return 0;
    const taken = Math.min(r.penalty, Math.max(0, seconds));
    r.penalty -= taken;
    return taken;
  }

  /** Retire a car (damage, black flag): it keeps its laps and is classified only if it covered enough. */
  retire(carId: number): void {
    const r = this.byId.get(carId);
    if (!r || r.status !== 'running' || this.final) return;
    r.status = 'dnf';
    this.pending.push({ type: 'retired', carId, tick: this.tick });
  }

  /** Race distance a car has covered, metres from the line (negative on the grid). */
  progressOf(carId: number): number {
    return this.byId.get(carId)?.progress ?? 0;
  }

  /**
   * Follow the cars after one simulation step. `tick` is the simulation tick after the step; `simEvents` what
   * the step reported (hard wall hits bring out flags). Returns what happened, in order.
   */
  step(cars: readonly Car[], tick: number, simEvents: readonly SimEvent[] = []): RaceEvent[] {
    const events: RaceEvent[] = this.pending.splice(0);
    const before = this.tick;
    this.tick = tick;
    if (this.final) return events;
    if (this.greenTick !== null && before < this.greenTick && tick >= this.greenTick)
      events.push({ type: 'formation', tick });
    const forming = this.lining;
    // the state the step ran under (flags change after the cars moved)
    const neutral = this.neutralised;
    const start = this.startTick;
    if (this.lightsNow && before < start && tick >= start) {
      events.push({ type: 'lightsOut', tick });
      // the standing restart's lights: green flag, racing again
      if (this.restart === 'lights') {
        this.restart = 'none';
        for (const e of this.flags?.standingStart(tick) ?? []) events.push(e);
      }
    }
    const racing = tick > start;
    const crossings: { runner: Runner; at: number }[] = [];
    for (const car of cars) {
      const r = this.byId.get(car.id);
      if (!r) continue;
      let moved = car.lapDistance - r.last;
      if (moved > this.length / 2) moved -= this.length;
      else if (moved < -this.length / 2) moved += this.length;
      r.last = car.lapDistance;
      if (r.status !== 'running') continue;
      if (neutral) r.neutral = true;
      const from = r.progress;
      r.progress += moved;
      if (forming) {
        this.speeds.set(r.carId, car.speed);
        this.followFormation(r, car, tick);
        continue;
      }
      if (racing) this.policeLimits(r, car, tick, events);
      // the step that starts at the lights-out tick is the first free one
      if (tick <= start && !r.jumped && r.progress - r.grid > this.jumpThreshold) {
        r.jumped = true;
        r.penalty += this.jumpPenalty;
        events.push({
          type: 'penalty',
          carId: r.carId,
          seconds: this.jumpPenalty,
          reason: 'jumpStart',
          tick,
        });
      }
      const line = (r.laps + 1) * this.length;
      if (racing && moved > 0 && r.progress >= line) {
        // when inside the tick the line was crossed: race times do not depend on the tick rate
        const share = (line - from) / moved;
        crossings.push({ runner: r, at: this.raceTime(tick - 1) + share * this.dt });
      }
    }
    // earlier crossings first, so two cars crossing in one tick finish in the right order
    crossings.sort((a, b) => a.at - b.at || a.runner.carId - b.runner.carId);
    const finishers: Runner[] = [];
    for (const { runner: r, at } of crossings) {
      r.laps++;
      r.lineTimes.push(at);
      events.push({ type: 'lap', carId: r.carId, lap: r.laps, time: at, tick });
      const lap = lapTimes(r.lineTimes).at(-1);
      // a lap under neutralisation is no fastest lap (the next one is judged after the flags' step)
      const uncounted = r.neutral;
      if (uncounted) r.neutralLaps.push(r.laps);
      if (
        lap !== undefined &&
        !uncounted &&
        !r.deleted.includes(r.laps) &&
        (!this.fastest || lap < this.fastest.time)
      ) {
        this.fastest = { carId: r.carId, time: lap };
        events.push({ type: 'fastestLap', carId: r.carId, lap: r.laps, time: lap, tick });
      }
      if (this.chequerTick === null && r.laps >= this.laps) {
        this.chequerTick = tick;
        this.winnerId = r.carId;
        this.closeTick =
          tick + Math.ceil(Math.max(CLOSE_MIN_SECONDS, (CLOSE_LAPS * at) / r.laps) / this.dt);
        events.push({ type: 'chequered', carId: r.carId, tick });
      }
      if (this.chequerTick !== null) {
        r.status = 'finished';
        r.progress = r.laps * this.length;
        r.finishTick = tick;
        r.finishTime = at;
        this.finishedCount++;
        finishers.push(r);
      }
    }
    if (finishers.length > 0) {
      const order = this.standings();
      for (const r of finishers) {
        const position = order.find((s) => s.carId === r.carId)?.position ?? order.length;
        events.push({ type: 'finished', carId: r.carId, position, tick });
      }
    }
    if (forming) {
      this.policeFormation(tick, events);
      this.endFormation(tick, events);
      // lining up for a standing restart: the safety car goes on to its garage
      if (this.restart === 'forming') this.stepFlags(cars, tick, false, simEvents, events);
    } else if (this.flags) {
      this.stepFlags(cars, tick, racing, simEvents, events);
      if (this.restart === 'none' && this.flags.standingRestart) this.lineUp(cars);
    }
    if (this.chequerTick !== null) {
      const running = this.runners.some((r) => r.status === 'running');
      if (!running || tick >= this.closeTick) {
        this.final = classify(
          this.runners.map((r) => this.record(r)),
          this.points,
        );
        events.push({ type: 'classified', tick });
      }
    }
    for (const e of events)
      if (e.type === 'restart') this.restartAt = { kind: e.kind, tick: e.tick };
    // a lap begun in this step starts neutral only if the race still is after it (the leader's crossing
    // that ends the safety car starts a racing lap)
    const after = this.neutralised;
    for (const { runner } of crossings) runner.neutral = after;
    return events;
  }

  /** How many cars have taken the chequered flag. */
  get finished(): number {
    return this.finishedCount;
  }

  /** The fastest lap of the race so far (deleted laps and laps under neutralisation left out). */
  get fastestLap(): { readonly carId: number; readonly time: number } | null {
    return this.fastest;
  }

  /** Track-limits offences of a car so far. */
  offences(carId: number): number {
    return this.byId.get(carId)?.offences ?? 0;
  }

  /** Laps of a car driven under neutralisation (no fastest lap, no best), 1-based. */
  neutralLaps(carId: number): readonly number[] {
    return this.byId.get(carId)?.neutralLaps ?? [];
  }

  /** Laps of a car whose times were deleted, 1-based. */
  deletedLaps(carId: number): readonly number[] {
    return this.byId.get(carId)?.deleted ?? [];
  }

  /** Flags and neutralisation after the step; passes where overtaking was not allowed cost a penalty. */
  private stepFlags(
    cars: readonly Car[],
    tick: number,
    racing: boolean,
    simEvents: readonly SimEvent[],
    events: RaceEvent[],
  ): void {
    const flags = this.flags;
    if (!flags) return;
    const view = [];
    for (const car of cars) {
      const r = this.byId.get(car.id);
      if (r)
        view.push({ car, progress: r.progress, laps: r.laps, running: r.status === 'running' });
    }
    const out = flags.step(
      view,
      tick,
      {
        racing,
        finishing: this.chequerTick !== null,
        raceTime: this.raceTime(tick),
        raceLaps: this.laps,
      },
      simEvents,
    );
    for (const e of out.events) events.push(e);
    for (const o of out.offences) {
      const r = this.byId.get(o.carId);
      if (!r || r.status !== 'running') continue;
      r.penalty += o.seconds;
      events.push({ type: 'penalty', carId: o.carId, seconds: o.seconds, reason: o.reason, tick });
    }
  }

  /**
   * No overtaking on the formation lap: a car ahead of one that started ahead of it on the grid has
   * FORMATION_GIVE_BACK to drop back behind it, or it is penalised. Passing a delayed car is allowed, and
   * the car it passed may take its slot back without offence. Parked cars and the last metres into the
   * boxes do not count (every car parks in its own box, which puts the grid order back).
   */
  private policeFormation(tick: number, events: RaceEvent[]): void {
    if (this.restart !== 'forming' && (this.greenTick === null || tick < this.greenTick)) return;
    const grace = Math.round(FORMATION_GIVE_BACK / this.dt);
    const seen = new Set<string>();
    for (const a of this.runners) {
      if (a.status !== 'running' || a.parked) continue;
      for (const b of this.runners) {
        if (b === a || b.place >= a.place || b.status !== 'running' || b.parked) continue;
        // on the road (a lapped car on the restart grid is a lap behind in distance, not on the road)
        if (this.roadGap(a.progress - b.progress) <= 0) continue;
        const key = `${String(a.carId)}:${String(b.carId)}`;
        seen.add(key);
        let pass = this.formationPasses.get(key);
        if (!pass) {
          const delayed = (this.speeds.get(b.carId) ?? 0) < FORMATION_DELAYED;
          pass = { since: tick, excused: delayed, penalised: false };
          this.formationPasses.set(key, pass);
        }
        if (pass.excused || pass.penalised || tick - pass.since < grace) continue;
        pass.penalised = true;
        a.penalty += FORMATION_PASS_PENALTY;
        events.push({
          type: 'penalty',
          carId: a.carId,
          seconds: FORMATION_PASS_PENALTY,
          reason: 'formationPass',
          tick,
        });
      }
    }
    // a place given back ends the matter (a penalty given stays given)
    for (const [key, pass] of this.formationPasses)
      if (!seen.has(key) && !pass.penalised) this.formationPasses.delete(key);
  }

  /** The formation pass `passer` owes `passed` (not yet given back, not excused), for the driver aids. */
  formationOwes(carId: number): number | null {
    for (const [key, pass] of this.formationPasses) {
      if (pass.excused || pass.penalised) continue;
      const [by, of] = key.split(':').map(Number);
      if (by === carId && of !== undefined) return of;
    }
    return null;
  }

  /** A car is parked once it is back at its box, slow, after most of a lap. */
  private followFormation(r: Runner, car: Car, tick: number): void {
    if (r.parked || r.status !== 'running') return;
    const remaining = r.grid + this.length - r.progress;
    if (
      r.progress - r.grid > this.length / 2 &&
      Math.abs(remaining) <= PARK_TOLERANCE &&
      car.speed < PARKED_SPEED
    ) {
      r.parked = true;
      this.firstParked ??= tick;
    }
  }

  /**
   * The formation lap is over when every running car is parked, or FORMATION_WAIT after the first one
   * parked. The lap driven does not count: distances go back one lap and the boxes are where the cars
   * stand now (for the jump-start check). The red lights are timed from here.
   */
  private endFormation(tick: number, events: RaceEvent[]): void {
    const all = this.runners.every((r) => r.parked || r.status !== 'running');
    const waited =
      this.firstParked !== null && tick - this.firstParked >= Math.round(FORMATION_WAIT / this.dt);
    if (!all && !waited) return;
    if (this.restart === 'forming') {
      // the restart grid stands: the boxes are where the cars are now (the jump-start check); the laps count
      for (const r of this.runners) r.grid = r.progress;
      this.lightsNow = this.pendingLights?.startingAt(tick) ?? null;
      this.restart = 'lights';
      if (!this.lightsNow) {
        this.restart = 'none';
        for (const e of this.flags?.standingStart(tick) ?? []) events.push(e);
      }
      return;
    }
    this.formationEnd = tick;
    for (const r of this.runners) {
      r.progress -= this.length;
      r.grid = r.progress;
    }
    this.lightsNow = this.pendingLights?.startingAt(tick) ?? null;
    events.push({ type: 'gridReady', tick });
  }

  /**
   * After the lap behind the safety car of a red flag's restart: the field lines up in the boxes of the
   * start grid in race order (the classification as it stands: a lapped car goes behind the cars on the lead
   * lap, wherever the queue had it), for a standing start. Each car's box is the next one up the road from
   * it; the formation lap's rules hold until it stands. A car out of order in front makes way (mustYield):
   * its place is excused, not a pass.
   */
  private lineUp(cars: readonly Car[]): void {
    const L = this.length;
    const running = new Set(cars.map((c) => c.id));
    const field = this.standings()
      .filter((s) => s.status === 'running' && running.has(s.carId))
      .map((s) => s.carId);
    if (field.length === 0) return;
    this.raceZero ??= this.startTick;
    this.restart = 'forming';
    this.restarts++;
    this.restartIds = field;
    this.firstParked = null;
    this.formationPasses.clear();
    let ahead: Runner | null = null;
    field.forEach((id, k) => {
      const r = this.byId.get(id);
      if (!r) return;
      // the box is RESTART_REACH behind the car at most, else the one a lap on
      const box = this.boxes[k] ?? this.boxes.at(-1) ?? 0;
      const target = box + L * Math.ceil((r.progress - RESTART_REACH - box) / L);
      r.grid = target - L;
      r.parked = false;
      r.place = k;
      r.ahead = ahead;
      ahead = r;
    });
    // out of grid order on the road already (lapped cars in the queue): no formation pass
    for (const a of this.runners)
      for (const b of this.runners) {
        if (a === b || b.place >= a.place || a.status !== 'running' || b.status !== 'running')
          continue;
        if (this.roadGap(a.progress - b.progress) <= 0) continue;
        const key = `${String(a.carId)}:${String(b.carId)}`;
        this.formationPasses.set(key, { since: this.tick, excused: true, penalised: false });
      }
  }

  /**
   * All four wheels beyond the white line at a marked corner: the lap's time is deleted; after
   * LIMIT_WARNINGS warnings a time penalty, and another every LIMITS_REPEAT offences after that. One
   * excursion counts once (one offence per corner per lap).
   */
  private policeLimits(r: Runner, car: Car, tick: number, events: RaceEvent[]): void {
    if (!this.limits || r.status !== 'running') return;
    const corner = this.limits.check(car.lapDistance, car.trackOffset);
    if (corner === null) return;
    const lap = r.laps + 1;
    const key = `${corner}@${String(lap)}`;
    if (key === r.lastOffence) return;
    r.lastOffence = key;
    r.offences++;
    if (!r.deleted.includes(lap)) r.deleted.push(lap);
    events.push({ type: 'trackLimits', carId: r.carId, corner, count: r.offences, lap, tick });
    const over = r.offences - LIMIT_WARNINGS - 1;
    if (over >= 0 && over % LIMITS_REPEAT === 0) {
      r.penalty += LIMITS_PENALTY;
      events.push({
        type: 'penalty',
        carId: r.carId,
        seconds: LIMITS_PENALTY,
        reason: 'trackLimits',
        tick,
      });
    }
  }

  private record(r: Runner): CarRecord {
    return {
      carId: r.carId,
      laps: r.laps,
      lineTimes: r.lineTimes,
      penalty: r.penalty,
      status: r.status,
      progress: r.progress,
      deleted: r.deleted,
      neutral: r.neutralLaps,
    };
  }

  /** A difference in race distance as metres on the road, in (-length/2, length/2]. */
  private roadGap(d: number): number {
    const L = this.length;
    const m = ((d % L) + L) % L;
    return m > L / 2 ? m - L : m;
  }

  /** Lap metres from the line to a lap distance, in (-length/2, length/2]: the grid is just behind it. */
  private signedFromLine(lapDistance: number, lineAt: number): number {
    const L = this.length;
    let d = (((lapDistance - lineAt) % L) + L) % L;
    if (d > L / 2) d -= L;
    return d;
  }
}
