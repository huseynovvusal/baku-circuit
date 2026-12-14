import { clamp, lerp } from '@/core/math';
import type { Car } from '@/sim/Car';
import type { CarInput, SimEvent } from '@/sim/types';
import type { PitLane } from '@/world/PitLane';
import type { Track } from '@/world/track';
import { SafetyCar } from './SafetyCar';

/**
 * The state of the whole track. green: racing (local yellows may be out); vsc / vscEnding: Virtual Safety
 * Car, every car on its delta; sc: the Safety Car is out (or about to come out) and the field queues behind it;
 * scIn: "safety car in this lap"; red: the race is stopped and the cars drive slowly to the pit lane;
 * suspended: they stand in the pit lane.
 */
export type TrackState = 'green' | 'vsc' | 'vscEnding' | 'sc' | 'scIn' | 'red' | 'suspended';

/** What race control does about an incident, least to most. */
export type Response = 'yellow' | 'vsc' | 'sc' | 'red';

/** The flag a marshal sector shows. `green`: waved for a few seconds where a yellow was just lifted. */
export type SectorFlag = 'none' | 'yellow' | 'double' | 'green' | 'red';

/** An incident set up in advance (URL `incident=<lap metres>@<seconds>&type=`; tests). */
export interface ForcedIncident {
  /** lap metres */
  readonly at: number;
  /** race seconds from lights out */
  readonly time: number;
  readonly type: Response;
}

/** What the flag rules announce (part of RaceControl's events). */
export type FlagEvent =
  | {
      readonly type: 'trackState';
      readonly state: TrackState;
      /** the race goes on behind the safety car after a red flag */
      readonly resumption: boolean;
      readonly tick: number;
    }
  | {
      /** a marshal sector's own flag changed (green state only) */
      readonly type: 'sectorFlag';
      /** 0-based */
      readonly sector: number;
      readonly flag: 'yellow' | 'double' | 'clear';
      readonly tick: number;
    }
  | {
      readonly type: 'incident';
      /** null: debris or a forced incident without a car */
      readonly carId: number | null;
      readonly sector: number;
      readonly tick: number;
    }
  /** lapped cars in the queue may overtake the field and the safety car */
  | { readonly type: 'unlap'; readonly tick: number }
  /** racing again after a neutralisation (comes with the green trackState) */
  | { readonly type: 'restart'; readonly kind: RestartKind; readonly tick: number };

/**
 * How the race resumed: at the end of the VSC; at the line after the safety car went in; at lights out of a
 * red flag's standing restart.
 */
export type RestartKind = 'vsc' | 'sc' | 'standing';

export interface NeutralConfig {
  readonly track: Track;
  /** the pit lane: the safety car's garage and the red-flag queue; without one SC and red fall back to VSC */
  readonly lane: PitLane | null;
  /** racing speed at a lap distance, m/s (the AI speed profile): deltas and the safety car's pace */
  readonly pace: (lapDistance: number) => number;
  /** marshal posts, lap metres: each starts a marshal sector; left out: a post every DEFAULT_POST_GAP */
  readonly posts?: readonly number[];
  /** where a car is in the pit lane (metres along it), or null on the track */
  readonly pitPosition?: (carId: number) => { readonly s: number } | null;
  /** incidents set up in advance: one, or several at different times */
  readonly forced?: ForcedIncident | readonly ForcedIncident[] | null;
  /** lapped cars may unlap themselves behind the safety car (default true) */
  readonly unlap?: boolean;
}

/** A car as race control follows it (RaceControl's runner plus the car). */
export interface NeutralRunner {
  readonly car: Car;
  /** race distance from the line, metres */
  readonly progress: number;
  readonly laps: number;
  /** still racing: not retired, not finished */
  readonly running: boolean;
}

/** The race around the flag rules this step. */
export interface NeutralContext {
  /** the race is on (lights out, no formation lap) */
  readonly racing: boolean;
  /** the chequered flag is out */
  readonly finishing: boolean;
  /** race seconds from lights out at this tick */
  readonly raceTime: number;
  readonly raceLaps: number;
}

/** A pass under yellow or behind the safety car that was not given back: a time penalty. */
export interface FlagOffence {
  readonly carId: number;
  readonly seconds: number;
  readonly reason: 'yellowFlag' | 'safetyCar';
}

export const DEFAULT_POST_GAP = 200;
/** A car below this speed for STOPPED_SECONDS has stopped, m/s. */
const STOP_SPEED = 3;
const STOPPED_SECONDS = 1;
/** A stopped car is going again above this speed, m/s. */
const MOVE_SPEED = 8;
/** No stopped cars in the first seconds after lights out (the field pulls away from the grid). */
const START_GRACE = 6;
/** A car this far beyond the asphalt's edge is off the track, metres. */
const OFF_MARGIN = 1.5;
/** Wall hits this hard leave debris (yellow), bring out the safety car, stop the race, m/s. */
export const CRASH_IMPACT = 20;
export const SC_IMPACT = 35;
export const RED_IMPACT = 55;
/** A car stopped on the track this long brings out the VSC (or the SC where the track is narrow), seconds. */
export const ESCALATE_STOPPED = 5;
/** A car stopped beside the track this long brings out the VSC, seconds. */
const ESCALATE_OFF = 10;
/** Narrower than this a stopped car needs the safety car, metres. */
const NARROW = 10;
/** A stopped car that does not move is recovered after this long (marshals push it clear), seconds. */
const RECOVER = 30;
/** Debris from a crash is cleared after this long, seconds. */
const DEBRIS = 20;
/** A green flag is waved this long where a yellow was lifted, seconds. */
const GREEN_SHOW = 5;
/** How long a forced incident stays, seconds (a red flag stays until the field is in the pit lane). */
const FORCED_SECONDS: Readonly<Record<Response, number>> = { yellow: 15, vsc: 20, sc: 30, red: 0 };
/** Shares of the racing speed: VSC delta, safety-car delta, red flag, safety car leading, waiting. */
export const VSC_SHARE = 0.62;
export const SC_DELTA = 0.68;
const RED_SHARE = 0.56;
export const SC_PACE = 0.6;
const SC_WAIT = 0.42;
/**
 * With the leader far behind (it was in the pits when the safety car joined) the safety car creeps, down to
 * this share from CREEP_FROM metres on, over CREEP_SPAN metres.
 */
const SC_CREEP = 0.1;
const CREEP_FROM = 300;
const CREEP_SPAN = 1200;
/** A lapped car on its way round to the back of the queue. */
const UNLAP_SHARE = 0.85;
/** Yellow speed caps, share of the racing speed, and how far before the sector they start, metres. */
const YELLOW_SHARE = 0.85;
const DOUBLE_SHARE = 0.6;
const YELLOW_AHEAD = 120;
/** Seconds of VSC at least, and of "VSC ending". */
const VSC_MIN = 12;
const VSC_ENDING = 10;
/** A car this close behind the car ahead (or the safety car) has joined the queue, metres between centres. */
export const QUEUE_REACH = 60;
/** The first car keeps this far behind the safety car, metres between centres. */
export const SC_GAP = 22;
/** Extra air the computer cars leave to the car ahead in the queue, metres. */
const QUEUE_AIR = 9;
/** The safety car stays out at least this long, and calls the field in after this long anyway, seconds. */
const SC_MIN_TRACK = 20;
const SC_QUEUE_TIMEOUT = 150;
/** The safety car calls the field in after this long on the track whatever the queue, seconds. */
const SC_TRACK_TIMEOUT = 330;
const UNLAP_TIMEOUT = 90;
/** The safety car is out of the garage at its spot by the pit exit, lights on, this long after the call, seconds. */
const SC_READY_DELAY = 3;
/** It joins the track when the leader is this far before the pit exit, metres (just in front of the leader). */
const EMERGE_FROM = 700;
const EMERGE_TO = 400;
/** It joins at the last moment of that window even when another car is about to pass the exit, metres. */
const EMERGE_LAST = 450;
/** A car that would reach the pit exit this many seconds from now meets the joining safety car there. */
const MERGE_EARLY = 2;
const MERGE_LATE = 6;
/** The pit lane leaves the track's side this far along it: a safety car beyond it no longer leads, metres. */
const LANE_APART = 140;
/** Red flag: the field stands in the pit lane this long, and goes there for at most this long, seconds. */
const SUSPEND = 15;
const RED_TIMEOUT = 300;
/** The red-flag queue starts this far before the end of the pit limit, metres along the lane. */
const HOLD_BEFORE_LIMIT_END = 6;
/** A car is waiting in the red-flag queue past this point of the lane, slower than this, metres and m/s. */
const QUEUE_FROM = 300;
const QUEUE_STILL = 0.5;
/** How fast a car falls back to its delta (1/s), and the least share of the delta speed it is held to. */
const GHOST_GAIN = 0.5;
const GHOST_FLOOR = 0.35;
/** A car may be this far behind its delta reference at most, metres (it can catch up, not bank a lap). */
const GHOST_LEAD = 150;
/**
 * A car this far before the pit lane's start (or on the strip where the lane runs along the track edge past
 * it) and this close to the left edge is turning in, metres.
 */
const ENTRY_BEFORE = 250;
const ENTRY_AFTER = 320;
const ENTRY_SIDE = 3.5;
/** A car must get this far ahead of another to have passed it (two cars abreast swap a few centimetres), metres. */
const PASS_MARGIN = 1.5;
/** A pass given back within this long is not penalised, seconds. */
const GIVE_BACK = 3;
export const YELLOW_PENALTY = 5;
export const NEUTRAL_PENALTY = 10;

const LEVEL: Readonly<Record<TrackState, number>> = {
  green: 0,
  vsc: 1,
  vscEnding: 1,
  sc: 2,
  scIn: 2,
  red: 3,
  suspended: 3,
};
const RESPONSE_LEVEL: Readonly<Record<Response, number>> = { yellow: 0, vsc: 1, sc: 2, red: 3 };

type IncidentKind = 'stopped' | 'crash' | 'off' | 'forced';

interface Incident {
  readonly key: string;
  readonly carId: number | null;
  readonly kind: IncidentKind;
  d: number;
  sector: number;
  onTrack: boolean;
  start: number;
  impact: number;
  readonly forced: Response | null;
}

interface Watch {
  readonly carId: number;
  stoppedTicks: number;
  /** stopped and recovered: no new incident until it moves */
  recovered: boolean;
  /** delta reference, race metres; null: none */
  ghost: number | null;
  /** behind the safety car: none, passing the queue, or on its way round to the back */
  unlap: 'no' | 'passing' | 'catching';
  /** no overtaking until the car has covered this much race distance (the line after a safety car) */
  releaseAt: number;
  queued: boolean;
  /** progress after the last step, and whether it was in the pit lane */
  last: number;
  lastInPit: boolean;
  /** what it may do, as of the last step */
  mayPass: boolean;
}

/** A pass to judge once the overtaken car has had its chance to get the place back. */
interface PendingPass {
  readonly by: number;
  readonly of: number;
  readonly tick: number;
  readonly seconds: number;
  readonly reason: FlagOffence['reason'];
}

/**
 * Flags and neutralisation as lockstep state: incidents seen from the cars (stopped, off the track, hard
 * wall hits) give yellow or double yellow in their marshal sector; by a fixed rule from the incident's
 * severity and place race control calls the Virtual Safety Car, the Safety Car or a red flag. It keeps every
 * car's delta reference, the safety car's path and the queue behind it, the red-flag queue in the pit lane,
 * and polices overtaking. Reads car states and wall hits only: no clock, no dice.
 */
export class Neutralisation {
  private stateNow: TrackState = 'green';
  private stateTick = 0;
  /** a red flag's restart: the safety car leads the field out of the pit lane */
  private resumption = false;
  private posts: number[];
  private readonly incidents: Incident[] = [];
  private readonly watch = new Map<number, Watch>();
  /** per sector: shown flag of the green state and until when a lifted yellow shows green */
  private sectorShown: ('none' | 'yellow' | 'double')[];
  private greenUntil: number[];
  private readonly pendingPasses: PendingPass[] = [];
  /** who is ahead in each pair of cars (`lower id:higher id`): +1 the lower id, -1 the higher; PASS_MARGIN hysteresis */
  private readonly pairOrder = new Map<string, 1 | -1>();
  readonly safetyCar: SafetyCar | null;
  /** lap distance and offset of the safety car on the lap (updated every step) */
  private scLap = 0;
  private scOffset = 0;
  /** safety-car timers: on track since, unlap phase since */
  private scOnTrack: number | null = null;
  /** tick the leader first joined the queue behind the safety car (this deployment) */
  private leaderQueued: number | null = null;
  private unlapSince: number | null = null;
  /** the red-flag queue may leave the pit lane */
  private released = false;
  /** a red flag's restart: the safety car is in, the field lines up on the grid for a standing start */
  private gridCalled = false;
  /** tick of the standing restart's lights out (the start's grace for slow cars counts from it too) */
  private standingStartTick = -Infinity;
  /** forced incidents already opened, by index */
  private readonly forcedDone = new Set<number>();
  /** release points set for the restart after the safety car */
  private releaseSet = false;
  /** sample hint for finding the safety car on the lap */
  private scHint: number | undefined;
  private tick = 0;
  private readonly unlapAllowed: boolean;

  constructor(
    private readonly config: NeutralConfig,
    private readonly dt: number,
    private readonly length: number,
  ) {
    this.posts = [];
    this.sectorShown = [];
    this.greenUntil = [];
    this.setPosts(config.posts ?? []);
    this.safetyCar = config.lane ? new SafetyCar(config.track, config.lane, config.pace) : null;
    this.unlapAllowed = config.unlap ?? true;
  }

  /**
   * The marshal posts (lap metres), each the start of a marshal sector; none: one every DEFAULT_POST_GAP.
   * Set before the race starts (the posts come from the track dressing, built after race control).
   */
  setPosts(posts: readonly number[]): void {
    const L = this.length;
    const list = posts.length > 0 ? [...posts] : [];
    if (list.length === 0) for (let d = 0; d < L; d += DEFAULT_POST_GAP) list.push(d);
    this.posts = [...new Set(list.map((d) => ((d % L) + L) % L))].sort((a, b) => a - b);
    this.sectorShown = this.posts.map(() => 'none');
    this.greenUntil = this.posts.map(() => -Infinity);
    for (const i of this.incidents) i.sector = this.sectorAt(i.d);
  }

  get state(): TrackState {
    return this.stateNow;
  }

  /** The red flag's restart behind the safety car is under way. */
  get resuming(): boolean {
    return this.resumption;
  }

  /**
   * A red flag's restart is a standing start: after the lap behind the safety car (which then goes in) the
   * field lines up on the grid; race control runs the start lights and calls `standingStart` at lights out.
   */
  get standingRestart(): boolean {
    return this.gridCalled;
  }

  /** Lights out of the standing restart: green, every car may race at once. */
  standingStart(tick: number): FlagEvent[] {
    const events: FlagEvent[] = [];
    if (!this.gridCalled) return events;
    this.gridCalled = false;
    this.standingStartTick = tick;
    for (const w of this.watch.values()) w.releaseAt = -Infinity;
    this.enter('green', tick, events, 'standing');
    return events;
  }

  /** Marshal sectors on the lap. */
  get sectorCount(): number {
    return this.posts.length;
  }

  /** Lap metres where each marshal sector starts (at its post). */
  get postDistances(): readonly number[] {
    return this.posts;
  }

  /** The marshal sector a lap distance lies in, 0-based. */
  sectorAt(lapDistance: number): number {
    const L = this.length;
    const d = ((lapDistance % L) + L) % L;
    const p = this.posts;
    let lo = 0;
    let hi = p.length - 1;
    if (d < (p[0] ?? 0)) return p.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((p[mid] ?? 0) <= d) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** What a marshal sector shows now. */
  sectorFlag(sector: number): SectorFlag {
    const s = this.stateNow;
    if (s === 'red' || s === 'suspended') return 'red';
    const local = this.sectorShown[sector] ?? 'none';
    if (s !== 'green') return local === 'double' ? 'double' : 'yellow';
    if (local !== 'none') return local;
    return this.tick < (this.greenUntil[sector] ?? -Infinity) ? 'green' : 'none';
  }

  /** The worst local flag out on the lap in the green state ('none' when none). */
  get worstYellow(): 'none' | 'yellow' | 'double' {
    let worst: 'none' | 'yellow' | 'double' = 'none';
    for (const f of this.sectorShown)
      if (f === 'double' || (f === 'yellow' && worst === 'none')) worst = f;
    return worst;
  }

  /** Seconds the current track state has lasted. */
  get stateSeconds(): number {
    return (this.tick - this.stateTick) * this.dt;
  }

  /**
   * The car's delta to its reference, seconds: positive while it stays slower than the VSC / SC delta, as the
   * dashboard shows it. Null when no delta applies.
   */
  delta(carId: number, car: Car, progress: number): number | null {
    const w = this.watch.get(carId);
    if (!w || w.ghost === null) return null;
    const v = Math.max(5, this.share() * this.config.pace(car.lapDistance));
    return (w.ghost - progress) / v;
  }

  /** May the car overtake now (as of the last step)? */
  mayPass(carId: number): boolean {
    return this.watch.get(carId)?.mayPass ?? true;
  }

  /** The car a pass not yet given back was made on, for the driver to let it by again; null if none. */
  owes(carId: number): number | null {
    return this.pendingPasses.find((p) => p.by === carId)?.of ?? null;
  }

  /** The car that took this one's place where passing was not allowed and must let it by; null if none. */
  owedBy(carId: number): number | null {
    return this.pendingPasses.find((p) => p.of === carId)?.by ?? null;
  }

  /** The car is in the queue behind the safety car. */
  queued(carId: number): boolean {
    return this.watch.get(carId)?.queued ?? false;
  }

  /** The car is unlapping itself behind the safety car. */
  unlapping(carId: number): boolean {
    return (this.watch.get(carId)?.unlap ?? 'no') !== 'no';
  }

  /** Extra air the computer drivers leave to the car ahead, metres. */
  followAir(carId: number): number {
    const s = this.stateNow;
    if ((s === 'sc' || s === 'scIn') && this.queued(carId)) return QUEUE_AIR;
    return s === 'red' ? QUEUE_AIR / 2 : 0;
  }

  /**
   * Red flag: where the head of the queue stops in the pit lane (metres along it); the others queue behind it.
   * Null when the lane is open.
   */
  get holdAt(): number | null {
    const lane = this.config.lane;
    if (!lane) return null;
    const s = this.stateNow;
    const holding = s === 'red' || s === 'suspended' || (this.resumption && !this.released);
    return holding ? lane.limitTo - HOLD_BEFORE_LIMIT_END : null;
  }

  /** The race goes to the pit lane: red flag (or the queue still held there). */
  get toPitLane(): boolean {
    return this.holdAt !== null;
  }

  /**
   * The highest speed the rules allow the car now, m/s (Infinity when none): delta, yellow sectors, the gap to
   * the safety car. Pure in the state and the car.
   */
  speedCap(carId: number, car: Car, progress: number): number {
    const w = this.watch.get(carId);
    if (!w || w.lastInPit) return Infinity;
    const vp = this.config.pace(car.lapDistance);
    const s = this.stateNow;
    if (s === 'green') return this.yellowCap(car, vp);
    if ((s === 'sc' || s === 'scIn') && w.unlap !== 'no') return UNLAP_SHARE * vp;
    if ((s === 'sc' || s === 'scIn') && w.queued) return this.queueCap(car);
    if (w.ghost === null) return Infinity;
    const ref = this.share() * vp;
    return Math.max(GHOST_FLOOR * ref, ref + GHOST_GAIN * (w.ghost - progress));
  }

  /**
   * The rules on what a driver asks: no power above the speed cap, the brakes well above it, Overtake Mode
   * only while overtaking is allowed. Returns the input itself when nothing changes.
   */
  limit(car: Car, input: CarInput, progress: number): CarInput {
    const cap = this.speedCap(car.id, car, progress);
    const v = car.speed;
    let { throttle, brake } = input;
    if (v > cap) throttle = 0;
    if (v > cap + 4) brake = Math.max(brake, clamp((v - cap - 4) * 0.08, 0.15, 0.7));
    const boost = input.overtake === true && !this.mayPass(car.id);
    if (throttle === input.throttle && brake === input.brake && !boost) return input;
    const out: CarInput = { ...input, throttle, brake };
    if (boost) delete out.overtake;
    return out;
  }

  /**
   * Follow the race after one simulation step. Returns what race control announces and the overtaking
   * offences found (penalties for RaceControl to add).
   */
  step(
    runners: readonly NeutralRunner[],
    tick: number,
    ctx: NeutralContext,
    simEvents: readonly SimEvent[],
  ): { events: FlagEvent[]; offences: FlagOffence[] } {
    this.tick = tick;
    const events: FlagEvent[] = [];
    const offences: FlagOffence[] = [];
    for (const r of runners) this.prepare(r);
    if (ctx.racing) {
      this.policePasses(runners, tick, offences);
      if (!ctx.finishing) {
        this.detect(runners, tick, ctx, simEvents, events);
        this.decide(tick, events);
      }
      this.runState(runners, tick, ctx, events);
      this.updateSectors(tick, events);
    }
    this.moveSafetyCar(runners);
    this.queueChain(runners);
    this.updateGhosts(runners);
    for (const r of runners) {
      const w = this.watch.get(r.car.id);
      if (!w) continue;
      w.last = r.progress;
      w.lastInPit = this.inPit(r.car.id);
      w.mayPass = this.allowedToPass(w, r);
    }
    return { events, offences };
  }

  private prepare(r: NeutralRunner): void {
    const id = r.car.id;
    if (this.watch.has(id)) return;
    this.watch.set(id, {
      carId: id,
      stoppedTicks: 0,
      recovered: false,
      ghost: null,
      unlap: 'no',
      releaseAt: -Infinity,
      queued: false,
      last: r.progress,
      lastInPit: this.inPit(id),
      mayPass: true,
    });
  }

  /**
   * On the pit lane's side of the road in the last metres before its entry: the car is turning in (passing
   * it there is no overtake). The lane leaves the track on the left.
   */
  private headingIn(car: Car): boolean {
    const lane = this.config.lane;
    if (!lane) return false;
    const entry = lane.lapAt[0] ?? 0;
    const L = this.length;
    // metres to the entry, from ENTRY_AFTER past it
    const before = ((this.gapAhead(car.lapDistance, entry) + ENTRY_AFTER) % L) - ENTRY_AFTER;
    if (before > ENTRY_BEFORE || before < -ENTRY_AFTER) return false;
    const half = this.config.track.widthAt(car.lapDistance) / 2;
    return car.trackOffset < -(half - ENTRY_SIDE);
  }

  private inPit(carId: number): boolean {
    return (this.config.pitPosition?.(carId) ?? null) !== null;
  }

  private share(): number {
    const s = this.stateNow;
    if (s === 'vsc' || s === 'vscEnding') return VSC_SHARE;
    if (s === 'red' || s === 'suspended') return RED_SHARE;
    return SC_DELTA;
  }

  private yellowCap(car: Car, vp: number): number {
    const here = this.sectorAt(car.lapDistance);
    const ahead = this.sectorAt(car.lapDistance + YELLOW_AHEAD);
    const flags = [this.sectorShown[here], this.sectorShown[ahead]];
    if (flags.includes('double')) return DOUBLE_SHARE * vp;
    if (flags.includes('yellow')) return YELLOW_SHARE * vp;
    return Infinity;
  }

  /** In the queue: the first car keeps SC_GAP to the safety car; the others follow the car ahead. */
  private queueCap(car: Car): number {
    const sc = this.safetyCar;
    if (!sc || !this.scLeads()) return Infinity;
    const gap = this.gapAhead(car.lapDistance, this.scLap);
    if (gap > QUEUE_REACH + 1) return Infinity;
    const room = gap - SC_GAP;
    return room >= 0 ? Math.sqrt(sc.speed ** 2 + 2 * 5 * room) : Math.max(0, sc.speed + room * 0.8);
  }

  /** The safety car is out on the track in front of the field (not yet in the lane on its way in). */
  private scLeads(): boolean {
    const sc = this.safetyCar;
    if (!sc) return false;
    return sc.place === 'track' || (sc.place === 'in' && sc.s < LANE_APART);
  }

  /** Lap metres from `from` forward to `to`, 0..length. */
  private gapAhead(from: number, to: number): number {
    const L = this.length;
    return (((to - from) % L) + L) % L;
  }

  private allowedToPass(w: Watch, r: NeutralRunner): boolean {
    if (w.lastInPit) return true;
    switch (this.stateNow) {
      case 'green': {
        if (r.progress < w.releaseAt) return false;
        const car = r.car;
        const here = this.sectorShown[this.sectorAt(car.lapDistance)] ?? 'none';
        const ahead = this.sectorShown[this.sectorAt(car.lapDistance + YELLOW_AHEAD)] ?? 'none';
        return here === 'none' && ahead === 'none';
      }
      case 'sc':
      case 'scIn':
        // past the safety car and the queue; on the way round to the back they keep their places
        return w.unlap === 'passing';
      default:
        return false;
    }
  }

  /** Stopped cars, cars off the track, hard wall hits, the forced incident. */
  private detect(
    runners: readonly NeutralRunner[],
    tick: number,
    ctx: NeutralContext,
    simEvents: readonly SimEvent[],
    events: FlagEvent[],
  ): void {
    const track = this.config.track;
    const forced = this.config.forced;
    const list: readonly ForcedIncident[] = !forced ? [] : 'type' in forced ? [forced] : forced;
    list.forEach((f, k) => {
      if (this.forcedDone.has(k) || ctx.raceTime < f.time) return;
      this.forcedDone.add(k);
      const key = k === 0 ? 'forced' : `forced:${String(k)}`;
      this.open(key, null, 'forced', f.at, true, tick, 0, f.type, events);
    });
    const early =
      ctx.raceTime < START_GRACE || (tick - this.standingStartTick) * this.dt < START_GRACE;
    const neutral = this.stateNow === 'red' || this.stateNow === 'suspended';
    for (const r of runners) {
      const car = r.car;
      const w = this.watch.get(car.id);
      // a car in the safety car's queue may crawl through the slow corners: not an incident
      if (!w || !r.running || this.inPit(car.id) || neutral || w.queued) {
        if (w) w.stoppedTicks = 0;
        continue;
      }
      const off = Math.abs(car.trackOffset) > track.widthAt(car.lapDistance) / 2 + OFF_MARGIN;
      if (car.speed < STOP_SPEED && !early) w.stoppedTicks++;
      else w.stoppedTicks = 0;
      if (car.speed > MOVE_SPEED) w.recovered = false;
      const stopKey = `stop:${String(car.id)}`;
      if (
        !w.recovered &&
        w.stoppedTicks >= Math.round(STOPPED_SECONDS / this.dt) &&
        !this.incidents.some((i) => i.key === stopKey)
      )
        this.open(stopKey, car.id, 'stopped', car.lapDistance, !off, tick, 0, null, events);
      const offKey = `off:${String(car.id)}`;
      if (off && car.speed >= STOP_SPEED && !this.incidents.some((i) => i.key === offKey))
        this.open(offKey, car.id, 'off', car.lapDistance, false, tick, 0, null, events);
    }
    for (const e of simEvents) {
      if (e.type !== 'wallHit' || e.impact < CRASH_IMPACT) continue;
      const r = runners.find((q) => q.car.id === e.carId);
      if (!r || !r.running || this.inPit(e.carId) || neutral) continue;
      const key = `crash:${String(e.carId)}`;
      const was = this.incidents.find((i) => i.key === key);
      if (was) {
        was.impact = Math.max(was.impact, e.impact);
        was.start = tick;
      } else
        this.open(key, e.carId, 'crash', r.car.lapDistance, true, tick, e.impact, null, events);
    }
    // incidents over: cars going again, back on the track, recovered, debris cleared
    for (let k = this.incidents.length - 1; k >= 0; k--) {
      const i = this.incidents[k];
      if (!i) continue;
      const age = (tick - i.start) * this.dt;
      const r = i.carId === null ? null : runners.find((q) => q.car.id === i.carId);
      const w = i.carId === null ? undefined : this.watch.get(i.carId);
      let over = false;
      if (i.kind === 'stopped') {
        if (!r || !r.running || this.inPit(i.carId ?? -1) || (r.car.speed > MOVE_SPEED && age > 1))
          over = true;
        else if (age >= RECOVER) {
          over = true;
          if (w) w.recovered = true;
        }
      } else if (i.kind === 'off') {
        over =
          !r ||
          !r.running ||
          Math.abs(r.car.trackOffset) <= track.widthAt(r.car.lapDistance) / 2 + OFF_MARGIN / 2;
      } else if (i.kind === 'crash') over = age >= DEBRIS;
      else {
        const lasts = FORCED_SECONDS[i.forced ?? 'yellow'];
        over = lasts > 0 && age >= lasts;
      }
      if (over) {
        this.incidents.splice(k, 1);
        this.greenUntil[i.sector] = tick + Math.round(GREEN_SHOW / this.dt);
      }
    }
  }

  private open(
    key: string,
    carId: number | null,
    kind: IncidentKind,
    d: number,
    onTrack: boolean,
    tick: number,
    impact: number,
    forced: Response | null,
    events: FlagEvent[],
  ): void {
    const sector = this.sectorAt(d);
    this.incidents.push({ key, carId, kind, d, sector, onTrack, start: tick, impact, forced });
    // one notice per car and incident: a crash and the stop after it are one
    const same = this.incidents.filter((i) => i.carId === carId && carId !== null).length > 1;
    if (!same && kind !== 'off') events.push({ type: 'incident', carId, sector, tick });
  }

  /** What an incident asks for now (a fixed rule from its kind, age, severity and place). */
  private severity(i: Incident, tick: number): Response {
    const age = (tick - i.start) * this.dt;
    switch (i.kind) {
      case 'forced':
        return i.forced ?? 'yellow';
      case 'crash':
        return i.impact >= RED_IMPACT ? 'red' : i.impact >= SC_IMPACT ? 'sc' : 'yellow';
      case 'off':
        return 'yellow';
      case 'stopped': {
        if (!i.onTrack) return age >= ESCALATE_OFF ? 'vsc' : 'yellow';
        if (age < ESCALATE_STOPPED) return 'yellow';
        return this.config.track.widthAt(i.d) < NARROW ? 'sc' : 'vsc';
      }
    }
  }

  /** Escalate when an incident asks for more than the track has now. */
  private decide(tick: number, events: FlagEvent[]): void {
    let want = 0;
    for (const i of this.incidents) want = Math.max(want, RESPONSE_LEVEL[this.severity(i, tick)]);
    // several cars stopped on the track close together: the track is blocked
    const stopped = this.incidents.filter((i) => i.kind === 'stopped' && i.onTrack);
    for (const a of stopped) {
      const near = stopped.filter((b) => {
        const n = this.posts.length;
        const d = Math.abs(a.sector - b.sector);
        return Math.min(d, n - d) <= 1;
      }).length;
      if (near >= 3) want = Math.max(want, 3);
      else if (near === 2) want = Math.max(want, 2);
    }
    // without a pit lane there is no safety car and no pit-lane queue: the VSC instead
    if (!this.config.lane) want = Math.min(want, 1);
    if (want <= LEVEL[this.stateNow]) return;
    this.enter(want === 3 ? 'red' : want === 2 ? 'sc' : 'vsc', tick, events);
  }

  private enter(
    state: TrackState,
    tick: number,
    events: FlagEvent[],
    /** the standing restart's lights out; left out: from the state left */
    restart?: RestartKind,
  ): void {
    const was = this.stateNow;
    this.stateNow = state;
    this.stateTick = tick;
    const sc = this.safetyCar;
    if (state === 'sc' && sc) {
      this.scOnTrack = null;
      this.leaderQueued = null;
      this.unlapSince = null;
      if (this.resumption) sc.deploy();
    }
    if (state === 'red') {
      this.released = false;
      this.gridCalled = false;
      if (sc && sc.place === 'out') sc.park();
      else sc?.callInThisLap();
      for (const w of this.watch.values()) w.unlap = 'no';
    }
    if (state === 'green') {
      for (const w of this.watch.values()) {
        // a car the restart found with no release point yet may race at once
        if (w.releaseAt === Infinity) w.releaseAt = -Infinity;
        w.ghost = null;
        w.unlap = 'no';
        w.queued = false;
      }
      this.resumption = false;
    }
    if (LEVEL[state] > LEVEL[was] && state !== 'suspended')
      // a fresh delta from where every car is now
      for (const w of this.watch.values()) w.ghost = null;
    events.push({ type: 'trackState', state, resumption: this.resumption, tick });
    if (state === 'green' && was !== 'green') {
      const kind = restart ?? (was === 'vsc' || was === 'vscEnding' ? 'vsc' : 'sc');
      events.push({ type: 'restart', kind, tick });
    }
  }

  /** The state's own course: VSC ending, the safety car's lap, the red flag's queue and restart. */
  private runState(
    runners: readonly NeutralRunner[],
    tick: number,
    ctx: NeutralContext,
    events: FlagEvent[],
  ): void {
    const s = this.stateNow;
    const age = (tick - this.stateTick) * this.dt;
    const serious = this.incidents.some((i) => RESPONSE_LEVEL[this.severity(i, tick)] >= 1);
    if (s === 'vsc' && !serious && age >= VSC_MIN) this.enter('vscEnding', tick, events);
    else if (s === 'vscEnding' && age >= VSC_ENDING) this.enter('green', tick, events);
    else if (s === 'sc') this.runSafetyCar(runners, tick, ctx, serious, events);
    else if (s === 'scIn') {
      // after a red flag the field lines up on the grid once the safety car turns into the pit lane (in the
      // order it has behind it)
      const sc = this.safetyCar;
      if (this.resumption) {
        if (!sc || sc.place === 'in' || sc.place === 'garage') this.gridCalled = true;
      } else if (!this.scLeads()) {
        // the safety car is in the lane: the cars race again from the line on
        if (!this.releaseSet) {
          this.releaseSet = true;
          this.setRelease(runners);
        }
        if (runners.some((r) => this.crossedRelease(r))) this.enter('green', tick, events);
      }
    } else if (s === 'red') {
      const inQueue = runners.every(
        (r) =>
          !r.running ||
          ((this.config.pitPosition?.(r.car.id)?.s ?? -1) >= QUEUE_FROM &&
            r.car.speed < QUEUE_STILL),
      );
      if (inQueue || age >= RED_TIMEOUT) {
        for (let k = this.incidents.length - 1; k >= 0; k--) {
          const i = this.incidents[k];
          if (i) this.greenUntil[i.sector] = tick + Math.round(GREEN_SHOW / this.dt);
        }
        this.incidents.length = 0;
        this.enter('suspended', tick, events);
      }
    } else if (s === 'suspended' && age >= SUSPEND) {
      this.resumption = true;
      this.enter('sc', tick, events);
    }
    if (this.resumption && !this.released) {
      const sc = this.safetyCar;
      const lane = this.config.lane;
      if (!sc || !lane || sc.place === 'track' || sc.s >= lane.length - 30) this.released = true;
    }
  }

  /** Release points: no overtaking until the car has crossed the line after the safety car went in. */
  private setRelease(runners: readonly NeutralRunner[]): void {
    const L = this.length;
    for (const r of runners) {
      const w = this.watch.get(r.car.id);
      if (w) w.releaseAt = (Math.floor(r.progress / L) + 1) * L;
    }
  }

  private crossedRelease(r: NeutralRunner): boolean {
    const w = this.watch.get(r.car.id);
    return (
      w !== undefined && r.running && Number.isFinite(w.releaseAt) && r.progress >= w.releaseAt
    );
  }

  private runSafetyCar(
    runners: readonly NeutralRunner[],
    tick: number,
    ctx: NeutralContext,
    serious: boolean,
    events: FlagEvent[],
  ): void {
    const sc = this.safetyCar;
    const lane = this.config.lane;
    if (!sc || !lane) return;
    // a few seconds after the call it stands lit at the pit exit; it joins just in front of the leader
    // (a red flag's restart: at once)
    if (sc.place === 'garage' || sc.waiting) {
      if (this.resumption) {
        sc.deploy();
        return;
      }
      if ((tick - this.stateTick) * this.dt < SC_READY_DELAY) return;
      sc.ready();
      const lead = this.leader(runners, true);
      const exitLap = lane.lapAt[lane.lapAt.length - 1] ?? 0;
      const before = lead ? this.gapAhead(lead.car.lapDistance, exitLap) : EMERGE_TO;
      if (before <= EMERGE_FROM && before >= EMERGE_TO) {
        if (before <= EMERGE_LAST || this.exitClear(runners, lead)) sc.deploy();
        return;
      }
      // the field is up the road, nobody between the pit exit and the leader: out at once, and the field
      // catches it up (waiting for the leader to come round would leave the track without it for a lap)
      if (before > EMERGE_FROM && this.noneBetween(runners, lead, before))
        if (this.exitClear(runners, lead)) sc.deploy();
      return;
    }
    if (sc.place !== 'track') return;
    this.scOnTrack ??= tick;
    if (!this.resumption) this.waveBy(runners);
    const onTrack = (tick - this.scOnTrack) * this.dt;
    const lead = this.leader(runners, false);
    // the last lap: the safety car goes in and the leader takes the flag
    const lastLap = lead !== null && lead.laps >= ctx.raceLaps - 1;
    const free = runners.filter((r) => r.running && !this.inPit(r.car.id));
    // after a red flag the whole field must be out of the pit lane first
    const formed =
      free.every((r) => this.watch.get(r.car.id)?.queued ?? false) &&
      (!this.resumption || free.length === runners.filter((r) => r.running).length);
    if (lead && this.leaderQueued === null && (this.watch.get(lead.car.id)?.queued ?? false))
      this.leaderQueued = tick;
    // the stragglers get SC_QUEUE_TIMEOUT from the leader's arrival (it may have had a lap to catch up)
    const queuedFor = this.leaderQueued === null ? 0 : (tick - this.leaderQueued) * this.dt;
    const timedOut = queuedFor >= SC_QUEUE_TIMEOUT || onTrack >= SC_TRACK_TIMEOUT;
    const ready = lastLap || (!serious && onTrack >= SC_MIN_TRACK && (formed || timedOut));
    if (!ready) return;
    // (a standing restart keeps the queue's order: no unlapping)
    if (!lastLap && this.unlapAllowed && !this.resumption && this.unlapSince === null) {
      this.unlapSince = tick;
      const lapped = this.lappedInQueue(runners);
      if (lapped.length > 0) {
        for (const id of lapped) {
          const w = this.watch.get(id);
          if (w) w.unlap = 'passing';
        }
        events.push({ type: 'unlap', tick });
      }
    }
    const passing = [...this.watch.values()].some((w) => w.unlap === 'passing');
    const waited = this.unlapSince !== null && (tick - this.unlapSince) * this.dt >= UNLAP_TIMEOUT;
    if (passing && !waited && !lastLap) return;
    sc.callInThisLap();
    for (const w of this.watch.values()) w.releaseAt = Infinity;
    this.releaseSet = false;
    this.enter('scIn', tick, events);
  }

  /**
   * No running car on the track would come to the pit exit before the leader (`before` metres from it): a
   * safety car joining there now is in front of the whole field and waves nobody by.
   */
  private noneBetween(
    runners: readonly NeutralRunner[],
    lead: NeutralRunner | null,
    before: number,
  ): boolean {
    const lane = this.config.lane;
    if (!lane || !lead) return false;
    const exitLap = lane.lapAt[lane.lapAt.length - 1] ?? 0;
    return runners.every(
      (r) =>
        r === lead ||
        !r.running ||
        this.inPit(r.car.id) ||
        this.gapAhead(r.car.lapDistance, exitLap) >= before,
    );
  }

  /** No car but the leader reaches the pit exit while the safety car would join the track there. */
  private exitClear(runners: readonly NeutralRunner[], lead: NeutralRunner | null): boolean {
    const lane = this.config.lane;
    if (!lane) return true;
    const exitLap = lane.lapAt[lane.lapAt.length - 1] ?? 0;
    return runners.every((r) => {
      if (r === lead || !r.running || this.inPit(r.car.id)) return true;
      const arrive = this.gapAhead(r.car.lapDistance, exitLap) / Math.max(r.car.speed, 5);
      return arrive < MERGE_EARLY || arrive > MERGE_LATE;
    });
  }

  /**
   * Cars between the safety car and the leader (out of the pits there, or the leader in the pits when the
   * safety car joined) are waved past, go round and join the back of the queue (the unlapping cars' way).
   */
  private waveBy(runners: readonly NeutralRunner[]): void {
    const lead = this.leader(runners, false);
    if (!lead || this.inPit(lead.car.id)) return;
    const leadGap = this.gapAhead(lead.car.lapDistance, this.scLap);
    for (const r of runners) {
      if (r === lead || !r.running || this.inPit(r.car.id)) continue;
      const w = this.watch.get(r.car.id);
      if (!w || w.unlap !== 'no') continue;
      if (this.gapAhead(r.car.lapDistance, this.scLap) < leadGap) w.unlap = 'passing';
    }
  }

  /** Cars in the queue between the safety car and the leader: a lap down. */
  private lappedInQueue(runners: readonly NeutralRunner[]): number[] {
    const lead = this.leader(runners, false);
    if (!lead) return [];
    const leadGap = this.gapAhead(lead.car.lapDistance, this.scLap);
    return runners
      .filter((r) => {
        const w = this.watch.get(r.car.id);
        if (!w || !w.queued || r === lead || !r.running) return false;
        return this.gapAhead(r.car.lapDistance, this.scLap) < leadGap;
      })
      .map((r) => r.car.id);
  }

  /** The race leader still running (and out of the pit lane, with `onTrack`). */
  private leader(runners: readonly NeutralRunner[], onTrack: boolean): NeutralRunner | null {
    let best: NeutralRunner | null = null;
    for (const r of runners) {
      if (!r.running || (onTrack && this.inPit(r.car.id))) continue;
      if (!best || r.progress > best.progress) best = r;
    }
    return best;
  }

  private moveSafetyCar(runners: readonly NeutralRunner[]): void {
    const sc = this.safetyCar;
    if (!sc) return;
    let share = SC_PACE;
    if (this.stateNow === 'red') share = RED_SHARE;
    else if (sc.place === 'track' && this.stateNow === 'sc') {
      // slow until the leader and the cars behind it have caught up (the waved cars do not count)
      let nearest = Infinity;
      for (const r of runners)
        if (r.running && !this.inPit(r.car.id) && this.watch.get(r.car.id)?.unlap === 'no')
          nearest = Math.min(nearest, this.gapAhead(r.car.lapDistance, this.scLap));
      if (nearest > QUEUE_REACH)
        share = lerp(SC_WAIT, SC_CREEP, clamp((nearest - CREEP_FROM) / CREEP_SPAN, 0, 1));
      // and slow while cars further back (out of the pits, say) are still on their way to the queue
      else if (
        runners.some(
          (r) => r.running && !this.inPit(r.car.id) && !(this.watch.get(r.car.id)?.queued ?? false),
        )
      )
        share = SC_WAIT;
    }
    sc.step(this.dt, share);
    const at = this.config.track.locate(sc.x, sc.y, this.scHint);
    this.scHint = at.index;
    this.scLap = sc.place === 'track' ? sc.d : at.d;
    this.scOffset = sc.place === 'track' ? sc.offset : at.offset;
    // the unlapping cars are past the safety car: on their way round
    if (this.scLeads())
      for (const r of runners) {
        const w = this.watch.get(r.car.id);
        if (!w || w.unlap !== 'passing') continue;
        const ahead = this.gapAhead(this.scLap, r.car.lapDistance);
        if (ahead > 30 && ahead < this.length / 2) w.unlap = 'catching';
      }
  }

  /** Lap distance and metres right of the centre of the safety car (for the drivers that see it). */
  get safetyCarOnLap(): { readonly d: number; readonly offset: number } {
    return { d: this.scLap, offset: this.scOffset };
  }

  /** Who is in the queue: from the safety car back, each car close behind the one before. */
  private queueChain(runners: readonly NeutralRunner[]): void {
    for (const w of this.watch.values()) w.queued = false;
    const s = this.stateNow;
    if ((s !== 'sc' && s !== 'scIn') || !this.scLeads()) return;
    const behind = runners
      .filter((r) => r.running && !this.inPit(r.car.id))
      .map((r) => ({ r, gap: this.gapAhead(r.car.lapDistance, this.scLap) }))
      .sort((a, b) => a.gap - b.gap || a.r.car.id - b.r.car.id);
    let last = 0;
    for (const { r, gap } of behind) {
      if (gap - last > QUEUE_REACH) break;
      last = gap;
      const w = this.watch.get(r.car.id);
      if (!w) continue;
      w.queued = true;
      if (w.unlap === 'catching') w.unlap = 'no';
    }
  }

  /** Delta references: fresh where a car comes out of the pit lane or the queue, run on at the delta speed. */
  private updateGhosts(runners: readonly NeutralRunner[]): void {
    const s = this.stateNow;
    const deltas = s !== 'green';
    const share = this.share();
    for (const r of runners) {
      const w = this.watch.get(r.car.id);
      if (!w) continue;
      if (!deltas || !r.running || this.inPit(r.car.id) || w.queued || w.unlap !== 'no') {
        w.ghost = null;
        continue;
      }
      if (w.ghost === null) {
        w.ghost = r.progress;
        continue;
      }
      const at = r.car.lapDistance + (w.ghost - r.progress);
      w.ghost += share * this.config.pace(at) * this.dt;
      w.ghost = Math.min(w.ghost, r.progress + GHOST_LEAD);
    }
  }

  /** Local yellows from the incidents in the green state, announced when they change. */
  private updateSectors(tick: number, events: FlagEvent[]): void {
    const n = this.posts.length;
    const next: ('none' | 'yellow' | 'double')[] = this.posts.map(() => 'none');
    for (const i of this.incidents) {
      const here = i.onTrack ? 'double' : 'yellow';
      next[i.sector] = here === 'double' || next[i.sector] !== 'double' ? here : 'double';
      const before = (i.sector - 1 + n) % n;
      if (next[before] === 'none') next[before] = 'yellow';
    }
    for (let k = 0; k < n; k++) {
      const flag = next[k] ?? 'none';
      if (flag === this.sectorShown[k]) continue;
      this.sectorShown[k] = flag;
      if (this.stateNow === 'green')
        events.push({
          type: 'sectorFlag',
          sector: k,
          flag: flag === 'none' ? 'clear' : flag,
          tick,
        });
    }
  }

  /**
   * The car of the two that has just got ahead of the other by PASS_MARGIN (race distance), or null. The
   * order of every pair is remembered with that much hysteresis, so two cars abreast do not pass each other
   * back and forth.
   */
  private passer(a: NeutralRunner, b: NeutralRunner): NeutralRunner | null {
    const lo = a.car.id < b.car.id ? a : b;
    const hi = lo === a ? b : a;
    const key = `${String(lo.car.id)}:${String(hi.car.id)}`;
    const diff = lo.progress - hi.progress;
    const was = this.pairOrder.get(key);
    const now: 1 | -1 | undefined =
      diff > PASS_MARGIN ? 1 : diff < -PASS_MARGIN ? -1 : (was ?? (diff >= 0 ? 1 : -1));
    if (now !== was) this.pairOrder.set(key, now);
    if (was === undefined || was === now) return null;
    return now === 1 ? lo : hi;
  }

  /**
   * Passes where overtaking was not allowed: the overtaken car must be a running car on the track (not one
   * in the pit lane, not the car of the incident); a pass given back within GIVE_BACK costs nothing.
   */
  private policePasses(
    runners: readonly NeutralRunner[],
    tick: number,
    offences: FlagOffence[],
  ): void {
    const live = runners.filter((r) => r.running);
    const onTrack = live.filter((r) => {
      const w = this.watch.get(r.car.id);
      return w !== undefined && !w.lastInPit && !this.inPit(r.car.id) && !this.headingIn(r.car);
    });
    // every pair's order, every step (a car in the pit lane is out of it: its pairs start afresh)
    const flips: [NeutralRunner, NeutralRunner][] = [];
    for (let i = 0; i < onTrack.length; i++)
      for (let j = i + 1; j < onTrack.length; j++) {
        const a = onTrack[i];
        const b = onTrack[j];
        if (!a || !b) continue;
        const by = this.passer(a, b);
        if (by) flips.push(by === a ? [a, b] : [b, a]);
      }
    for (const r of live)
      if (!onTrack.includes(r))
        for (const key of [...this.pairOrder.keys()])
          if (key.split(':').includes(String(r.car.id))) this.pairOrder.delete(key);
    for (const [a, b] of flips) {
      const wa = this.watch.get(a.car.id);
      if (!wa || wa.mayPass) continue;
      if (this.incidents.some((i) => i.carId === b.car.id)) continue;
      if (this.pendingPasses.some((p) => p.by === a.car.id && p.of === b.car.id)) continue;
      // taking back a place just lost is no offence: it gives the other car's pass back
      const back = this.pendingPasses.findIndex((p) => p.by === b.car.id && p.of === a.car.id);
      if (back >= 0) {
        this.pendingPasses.splice(back, 1);
        continue;
      }
      const yellow = this.stateNow === 'green';
      this.pendingPasses.push({
        by: a.car.id,
        of: b.car.id,
        tick,
        seconds: yellow ? YELLOW_PENALTY : NEUTRAL_PENALTY,
        reason: yellow ? 'yellowFlag' : 'safetyCar',
      });
    }
    const grace = Math.round(GIVE_BACK / this.dt);
    for (let k = this.pendingPasses.length - 1; k >= 0; k--) {
      const p = this.pendingPasses[k];
      if (!p) continue;
      const a = live.find((r) => r.car.id === p.by);
      const b = live.find((r) => r.car.id === p.of);
      // given back, or one of the two is out of it (retired, finished, pitting)
      if (!a || !b || b.progress >= a.progress || this.inPit(p.of)) {
        this.pendingPasses.splice(k, 1);
        // given back: the passed car is ahead again (no new pass when it pulls clear)
        if (a && b && b.progress >= a.progress) {
          const lo = Math.min(p.by, p.of);
          this.pairOrder.set(`${String(lo)}:${String(Math.max(p.by, p.of))}`, lo === p.of ? 1 : -1);
        }
        continue;
      }
      if (tick - p.tick < grace) continue;
      this.pendingPasses.splice(k, 1);
      offences.push({ carId: p.by, seconds: p.seconds, reason: p.reason });
    }
  }
}
