import type { Car } from '@/sim/Car';
import { classify, type CarRecord, type CarStatus, type ResultRow } from './classification';
import type { StartLights } from './StartLights';

/**
 * grid: cars wait in their boxes before the first red light; lights: the five lights run; racing: from
 * lights out; finishing: the leader has taken the chequered flag and the others finish their lap;
 * classified: results are final.
 */
export type RacePhase = 'grid' | 'lights' | 'racing' | 'finishing' | 'classified';

export type PenaltyReason = 'jumpStart' | 'stewards';

/** What race control announces. `tick` is the simulation tick after the step that made it happen. */
export type RaceEvent =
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
  | { readonly type: 'retired'; readonly carId: number; readonly tick: number }
  | { readonly type: 'classified'; readonly tick: number };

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
/** After the winner's flag the results close at the latest this many of the winner's average laps later. */
const CLOSE_LAPS = 1.5;
const CLOSE_MIN_SECONDS = 30;

interface Runner {
  readonly carId: number;
  /** race distance from the line, metres: negative on the grid, one lap per track length */
  progress: number;
  last: number;
  readonly grid: number;
  laps: number;
  readonly lineTimes: number[];
  penalty: number;
  jumped: boolean;
  status: CarStatus;
  /** tick of the flag, for the order among finished cars */
  finishTick: number;
  finishTime: number;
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
  private readonly lights: StartLights | null;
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

  constructor(
    config: RaceConfig,
    cars: readonly Car[],
    /** simulation tick the cars stand at now */
    tick = 0,
  ) {
    this.laps = Math.max(1, Math.round(config.laps));
    this.length = config.trackLength;
    this.dt = config.dt;
    this.lights = config.lights;
    this.jumpThreshold = config.jumpThreshold ?? JUMP_THRESHOLD;
    this.jumpPenalty = config.jumpPenalty ?? JUMP_PENALTY;
    this.tick = tick;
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
        };
      });
    for (const r of this.runners) this.byId.set(r.carId, r);
  }

  /** Tick of lights out; without lights the race started at the tick RaceControl was made. */
  get startTick(): number {
    return this.lights?.lightsOutTick ?? 0;
  }

  get phase(): RacePhase {
    if (this.final) return 'classified';
    if (this.chequerTick !== null) return 'finishing';
    const lights = this.lights;
    if (lights && this.tick < lights.lightsOutTick)
      return this.tick < (lights.onTicks[0] ?? 0) ? 'grid' : 'lights';
    return 'racing';
  }

  /** Must the cars stand still in the step that starts at this tick? */
  holding(tick: number): boolean {
    return this.lights?.holding(tick) ?? false;
  }

  /** Race time at a tick, seconds from lights out (negative before). */
  raceTime(tick = this.tick): number {
    return (tick - this.startTick) * this.dt;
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
    return this.final ?? classify(this.runners.map((r) => this.record(r)));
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

  /** Retire a car (damage, black flag): it keeps its laps and is classified only if it covered enough. */
  retire(carId: number): void {
    const r = this.byId.get(carId);
    if (!r || r.status !== 'running' || this.final) return;
    r.status = 'dnf';
    this.pending.push({ type: 'retired', carId, tick: this.tick });
  }

  /**
   * Follow the cars after one simulation step. `tick` is the simulation tick after the step. Returns what
   * happened, in order.
   */
  step(cars: readonly Car[], tick: number): RaceEvent[] {
    const events: RaceEvent[] = this.pending.splice(0);
    const before = this.tick;
    this.tick = tick;
    if (this.final) return events;
    const start = this.startTick;
    if (this.lights && before < start && tick >= start) events.push({ type: 'lightsOut', tick });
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
      const from = r.progress;
      r.progress += moved;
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
    if (this.chequerTick !== null) {
      const running = this.runners.some((r) => r.status === 'running');
      if (!running || tick >= this.closeTick) {
        this.final = classify(this.runners.map((r) => this.record(r)));
        events.push({ type: 'classified', tick });
      }
    }
    return events;
  }

  /** How many cars have taken the chequered flag. */
  get finished(): number {
    return this.finishedCount;
  }

  private record(r: Runner): CarRecord {
    return {
      carId: r.carId,
      laps: r.laps,
      lineTimes: r.lineTimes,
      penalty: r.penalty,
      status: r.status,
      progress: r.progress,
    };
  }

  /** Lap metres from the line to a lap distance, in (-length/2, length/2]: the grid is just behind it. */
  private signedFromLine(lapDistance: number, lineAt: number): number {
    const L = this.length;
    let d = (((lapDistance - lineAt) % L) + L) % L;
    if (d > L / 2) d -= L;
    return d;
  }
}
