import type { SegmentSpec } from './Session';
import { planRuns, type LapEstimates } from './SessionPlan';

/**
 * garage: parked in the pit lane; out: from the pit exit to the line; push: on a timed lap; in: on the way
 * back to the pit entry (after the planned laps, or after the chequered flag).
 */
export type CarMode = 'garage' | 'out' | 'push' | 'in';

/**
 * running: the clock runs; chequered: the clock has run out and cars finish the timed lap they started;
 * break: between two knockout segments; over: the session is done and the results are final.
 */
export type SessionPhase = 'running' | 'chequered' | 'break' | 'over';

/** What a car needs to be followed: its id and where it is along the lap. */
export interface SessionCar {
  readonly id: number;
  readonly lapDistance: number;
}

/** What the session announces. `tick` is the simulation tick after the step that made it happen. */
export type SessionEvent =
  | { readonly type: 'segmentStart'; readonly segment: number; readonly tick: number }
  | { readonly type: 'chequered'; readonly segment: number; readonly tick: number }
  | {
      readonly type: 'segmentEnd';
      readonly segment: number;
      /** cars knocked out, fastest first */
      readonly eliminated: readonly number[];
      readonly tick: number;
    }
  | { readonly type: 'over'; readonly tick: number }
  | {
      readonly type: 'lap';
      readonly carId: number;
      readonly segment: number;
      /** lap time, seconds */
      readonly time: number;
      readonly valid: boolean;
      /** the driver's best of the segment */
      readonly personalBest: boolean;
      /** the best of the segment over the whole field */
      readonly sessionBest: boolean;
      readonly tick: number;
    }
  | { readonly type: 'lapDeleted'; readonly carId: number; readonly tick: number }
  /** the car leaves its garage: put it on the track at the pit exit */
  | { readonly type: 'release'; readonly carId: number; readonly tick: number }
  /** the car is back: put it in its garage */
  | { readonly type: 'park'; readonly carId: number; readonly tick: number };

export interface SessionConfig {
  readonly segments: readonly SegmentSpec[];
  /** lap length, metres */
  readonly trackLength: number;
  /** lap metre of the timing line */
  readonly lineAt: number;
  /** lap metres where the pit lane leaves the track and where it joins it again */
  readonly pitEntry: number;
  readonly pitExit: number;
  /** seconds per simulation tick */
  readonly dt: number;
  /** cars a person drives: they go out at the start of each segment they are in and stay out */
  readonly humans: readonly number[];
  /** lap time estimates for the computer cars' run plan */
  readonly estimates: LapEstimates;
  /** practice: computer cars keep doing runs; qualifying: two runs per segment at most */
  readonly repeatRuns: boolean;
  /** pause between two segments, ticks */
  readonly breakTicks: number;
}

/** One line of the session order. */
export interface SessionStanding {
  readonly carId: number;
  readonly position: number;
  /** best valid lap of the segment shown, seconds */
  readonly best: number | null;
  /** behind the best lap of that segment, seconds; null without a time (and for the fastest car) */
  readonly gap: number | null;
  readonly mode: CarMode;
  /** knocked out in an earlier segment */
  readonly eliminated: boolean;
  /** would be knocked out if the segment ended now */
  readonly dropZone: boolean;
  /** valid timed laps in the segment shown */
  readonly laps: number;
  /** the lap being driven counts (a flying lap that has not been deleted) */
  readonly flying: boolean;
}

/** A pit exit is clear when no running car is within this many metres before it... */
const EXIT_CLEAR_BEHIND = 250;
/** ...or this many metres after it. */
const EXIT_CLEAR_AHEAD = 40;
/**
 * After the flag, results close at the latest this many flying laps later: a car stopped out on track
 * does not hold up the session.
 */
const CLOSE_LAPS = 1.5;

interface Runner {
  readonly carId: number;
  readonly human: boolean;
  mode: CarMode;
  /** distance covered since the car was put on the track, metres, counted from the line */
  progress: number;
  last: number | null;
  nextLine: number;
  nextEntry: number;
  /** session time the timed lap began, seconds; null when not on a timed lap */
  lapStart: number | null;
  lapValid: boolean;
  /** flying laps done on this run */
  pushDone: number;
  /** release times still to come this segment, ticks */
  runs: number[];
  /** best valid lap and when it was set, per segment */
  readonly best: (number | null)[];
  readonly bestAt: number[];
  readonly laps: number[];
  /** segment the car was knocked out in; null while it is still in */
  outIn: number | null;
  /** a person sent the car in: it stays in its garage until the next segment */
  benched: boolean;
}

/**
 * Practice and qualifying as lockstep state: the session clock in ticks, segments and the chequered flag,
 * laps and their validity, the order by best lap, knockouts and the grid. It also decides when each
 * computer car goes out and comes in. Stepped after every simulation step with the cars and the tick; reads
 * lap distances only, uses no clock and no randomness, so every machine gets the same session. Moving a car
 * between garage and track is left to the caller: it answers 'release' and 'park' events in the same tick.
 */
export class SessionControl {
  private readonly runners: Runner[];
  private readonly byId = new Map<number, Runner>();
  private readonly pending: SessionEvent[] = [];
  private readonly L: number;
  private readonly dt: number;
  private segmentIndex = 0;
  private segmentStart: number;
  private phaseNow: SessionPhase = 'running';
  private breakEnd = 0;
  private closeTick = Infinity;
  private tick: number;
  /** order of the field at the end of each finished segment, fastest first */
  private readonly segmentOrders: number[][] = [];
  private final: number[] | null = null;

  constructor(
    private readonly config: SessionConfig,
    carIds: readonly number[],
    /** simulation tick the session starts at */
    tick = 0,
  ) {
    this.L = config.trackLength;
    this.dt = config.dt;
    this.tick = tick;
    this.segmentStart = tick;
    const humans = new Set(config.humans);
    const segs = config.segments.length;
    this.runners = [...carIds]
      .sort((a, b) => a - b)
      .map((carId) => ({
        carId,
        human: humans.has(carId),
        mode: 'garage',
        progress: 0,
        last: null,
        nextLine: 0,
        nextEntry: 0,
        lapStart: null,
        lapValid: true,
        pushDone: 0,
        runs: [],
        best: Array.from({ length: segs }, () => null),
        bestAt: Array.from({ length: segs }, () => 0),
        laps: Array.from({ length: segs }, () => 0),
        outIn: null,
        benched: false,
      }));
    for (const r of this.runners) this.byId.set(r.carId, r);
    this.beginSegment(0, tick);
    this.pending.push({ type: 'segmentStart', segment: 0, tick });
  }

  get phase(): SessionPhase {
    return this.phaseNow;
  }

  /** Index into the segments of the one running (or just finished). */
  get segment(): number {
    return this.segmentIndex;
  }

  get segments(): readonly SegmentSpec[] {
    return this.config.segments;
  }

  get segmentSpec(): SegmentSpec | undefined {
    return this.config.segments[this.segmentIndex];
  }

  /** Seconds left on the session clock (0 once the flag is out); during a break, until the next segment. */
  get remaining(): number {
    if (this.phaseNow === 'break') return Math.max(0, (this.breakEnd - this.tick) * this.dt);
    if (this.phaseNow !== 'running') return 0;
    return Math.max(0, (this.endTick - this.tick) * this.dt);
  }

  /** Tick the flag comes out in the current segment. */
  get endTick(): number {
    return this.segmentStart + (this.segmentSpec?.ticks ?? 0);
  }

  /** The final order (seats, fastest first) once the session is over: the grid after qualifying. */
  get results(): readonly number[] | null {
    return this.final;
  }

  modeOf(carId: number): CarMode {
    return this.byId.get(carId)?.mode ?? 'garage';
  }

  /** Is the car out of the session (knocked out, or done)? Its driver should leave it in the garage. */
  isOut(carId: number): boolean {
    const r = this.byId.get(carId);
    return !r || r.outIn !== null || this.phaseNow === 'over';
  }

  /** Delete the lap a car is on (track limits, stewards): the time of it will not count. */
  deleteLap(carId: number): void {
    const r = this.byId.get(carId);
    if (!r || r.lapStart === null || !r.lapValid) return;
    r.lapValid = false;
    this.pending.push({ type: 'lapDeleted', carId, tick: this.tick });
  }

  /** A person calls the car in at once (to skip the segment): parked now, out again next segment. */
  callIn(carId: number): void {
    const r = this.byId.get(carId);
    if (!r) return;
    r.benched = true;
    if (r.mode !== 'garage') this.park(r, this.pending, this.tick);
  }

  /**
   * The order of the segment being run (or the last one, once over): cars with a time by best lap (the
   * earlier of two equal times first), then cars without one, then the cars knocked out earlier in the
   * order they were knocked out.
   */
  standings(): SessionStanding[] {
    const seg = Math.min(this.segmentIndex, this.config.segments.length - 1);
    const spec = this.config.segments[seg];
    const inSeg = this.runners.filter((r) => r.outIn === null || r.outIn >= seg);
    const ranked = this.rank(inSeg, seg);
    const leader = ranked[0]?.best[seg] ?? null;
    const cut = this.phaseNow === 'over' ? 0 : (spec?.cut ?? 0);
    const rows: SessionStanding[] = [];
    const push = (r: Runner, seg2: number, eliminated: boolean, dropZone: boolean): void => {
      const best = r.best[seg2] ?? null;
      rows.push({
        carId: r.carId,
        position: rows.length + 1,
        best,
        gap: best !== null && leader !== null && seg2 === seg ? best - leader : null,
        mode: r.mode,
        eliminated,
        dropZone,
        laps: r.laps[seg2] ?? 0,
        flying: r.lapStart !== null && r.lapValid,
      });
    };
    ranked.forEach((r, i) => {
      const eliminatedNow = r.outIn === seg && this.phaseNow !== 'running';
      push(r, seg, eliminatedNow, i >= ranked.length - cut && !eliminatedNow);
    });
    for (let s = seg - 1; s >= 0; s--) {
      const order = this.segmentOrders[s] ?? [];
      for (const id of order) {
        const r = this.byId.get(id);
        if (r && r.outIn === s) push(r, s, true, false);
      }
    }
    return rows;
  }

  /** Follow the cars after one simulation step. `tick` is the tick after the step. */
  step(cars: readonly SessionCar[], tick: number): SessionEvent[] {
    const events: SessionEvent[] = this.pending.splice(0);
    this.tick = tick;
    if (this.phaseNow === 'over') {
      this.follow(cars, tick, events);
      return events;
    }
    if (this.phaseNow === 'running' && tick >= this.endTick) {
      this.phaseNow = 'chequered';
      const spec = this.segmentSpec;
      this.closeTick = tick + Math.ceil((CLOSE_LAPS * this.config.estimates.push) / this.dt);
      if (spec) events.push({ type: 'chequered', segment: this.segmentIndex, tick });
    }
    if (this.phaseNow === 'break' && tick >= this.breakEnd) {
      for (const r of this.runners) if (r.mode !== 'garage') this.park(r, events, tick);
      this.beginSegment(this.segmentIndex + 1, tick);
      events.push({ type: 'segmentStart', segment: this.segmentIndex, tick });
    }
    this.follow(cars, tick, events);
    if (this.phaseNow === 'chequered') {
      const waiting = this.runners.some((r) => r.lapStart !== null && r.mode === 'push');
      if (!waiting || tick >= this.closeTick) this.closeSegment(events, tick);
    }
    if (this.phaseNow === 'running') this.releaseCars(cars, events, tick);
    return events;
  }

  private follow(cars: readonly SessionCar[], tick: number, events: SessionEvent[]): void {
    const crossings: { r: Runner; at: number }[] = [];
    const entries: Runner[] = [];
    const half = this.L / 2;
    for (const car of cars) {
      const r = this.byId.get(car.id);
      if (!r || r.mode === 'garage') continue;
      if (r.last === null) {
        this.placeOnLap(r, car.lapDistance);
        continue;
      }
      let moved = car.lapDistance - r.last;
      if (moved > half) moved -= this.L;
      else if (moved < -half) moved += this.L;
      r.last = car.lapDistance;
      if (moved <= 0) continue;
      const from = r.progress;
      r.progress += moved;
      if (r.progress >= r.nextLine) {
        const share = (r.nextLine - from) / moved;
        crossings.push({ r, at: (tick - 1 + share) * this.dt });
        r.nextLine += this.L;
      }
      if (r.progress >= r.nextEntry) {
        r.nextEntry += this.L;
        entries.push(r);
      }
    }
    crossings.sort((a, b) => a.at - b.at || a.r.carId - b.r.carId);
    for (const { r, at } of crossings) this.onLine(r, at, events, tick);
    for (const r of entries) if (r.mode === 'in') this.park(r, events, tick);
  }

  /**
   * Start following a car that was just released (the step after). A car that starts between the pit entry
   * and the line (in the pit lane, before the line) crosses the line in the lane first: that crossing is not
   * the start of a lap, the next one on the track is.
   */
  private placeOnLap(r: Runner, lapDistance: number): void {
    const L = this.L;
    const fromLine = (((lapDistance - this.config.lineAt) % L) + L) % L;
    const entry = (((this.config.pitEntry - this.config.lineAt) % L) + L) % L;
    r.last = lapDistance;
    r.nextLine = L;
    r.nextEntry = entry;
    r.progress = fromLine >= entry ? fromLine - L : fromLine;
  }

  private onLine(r: Runner, at: number, events: SessionEvent[], tick: number): void {
    const seg = this.segmentIndex;
    if (r.mode === 'push' && r.lapStart !== null) this.lapDone(r, at - r.lapStart, events, tick);
    r.lapStart = null;
    // a lap begun before the flag still counts; the line crossed after it is the chequered flag
    const between = this.phaseNow === 'break' || this.phaseNow === 'over';
    if (between || at >= this.endTick * this.dt) {
      r.mode = 'in';
      return;
    }
    const spec = this.config.segments[seg];
    const wantsMore = r.human || r.mode === 'out' || r.pushDone < (spec?.pushLaps ?? 1);
    if (wantsMore) {
      r.mode = 'push';
      r.lapStart = at;
      r.lapValid = true;
    } else r.mode = 'in';
  }

  private lapDone(r: Runner, time: number, events: SessionEvent[], tick: number): void {
    const seg = this.segmentIndex;
    r.pushDone++;
    const valid = r.lapValid;
    let personalBest = false;
    let sessionBest = false;
    if (valid) {
      r.laps[seg] = (r.laps[seg] ?? 0) + 1;
      const own = r.best[seg] ?? null;
      if (own === null || time < own) {
        personalBest = true;
        let field: number | null = null;
        for (const o of this.runners) {
          const b = o.best[seg] ?? null;
          if (b !== null && (field === null || b < field)) field = b;
        }
        sessionBest = field === null || time < field;
        r.best[seg] = time;
        r.bestAt[seg] = tick;
      }
    }
    events.push({
      type: 'lap',
      carId: r.carId,
      segment: seg,
      time,
      valid,
      personalBest,
      sessionBest,
      tick,
    });
  }

  private park(r: Runner, events: SessionEvent[], tick: number): void {
    r.mode = 'garage';
    r.last = null;
    r.lapStart = null;
    events.push({ type: 'park', carId: r.carId, tick });
  }

  private beginSegment(index: number, tick: number): void {
    this.segmentIndex = index;
    this.segmentStart = tick;
    this.phaseNow = 'running';
    this.closeTick = Infinity;
    const spec = this.config.segments[index];
    if (!spec) return;
    const ai = this.runners.filter((r) => r.outIn === null && !r.human);
    const seconds = spec.ticks * this.dt;
    const count = ai.length;
    // the order cars go out in turns round from segment to segment, so nobody is always first
    ai.forEach((r, i) => {
      const rank = (i + index * 3) % Math.max(1, count);
      r.runs = planRuns(
        seconds,
        this.config.estimates,
        rank,
        count,
        spec.pushLaps,
        this.config.repeatRuns,
      ).map((s) => tick + Math.round(s / this.dt));
    });
    for (const r of this.runners) {
      r.benched = false;
      if (r.human && r.outIn === null) r.runs = [tick];
    }
  }

  private releaseCars(cars: readonly SessionCar[], events: SessionEvent[], tick: number): void {
    for (const r of this.runners) {
      if (r.mode !== 'garage' || r.outIn !== null || r.benched) continue;
      const due = r.runs[0];
      if (due === undefined || due > tick) continue;
      if (!this.exitClear(cars)) return;
      r.runs.shift();
      r.mode = 'out';
      r.pushDone = 0;
      r.lapStart = null;
      r.last = null;
      events.push({ type: 'release', carId: r.carId, tick });
    }
  }

  /** No running car close before or just after the pit exit (one release per tick at most). */
  private exitClear(cars: readonly SessionCar[]): boolean {
    const L = this.L;
    for (const car of cars) {
      const r = this.byId.get(car.id);
      if (!r || r.mode === 'garage') continue;
      // a car released this tick has not moved yet: it is at the exit
      if (r.last === null) return false;
      const d = (((car.lapDistance - this.config.pitExit) % L) + L) % L;
      if (d < EXIT_CLEAR_AHEAD || d > L - EXIT_CLEAR_BEHIND) return false;
    }
    return true;
  }

  private closeSegment(events: SessionEvent[], tick: number): void {
    const seg = this.segmentIndex;
    const spec = this.config.segments[seg];
    const inSeg = this.runners.filter((r) => r.outIn === null);
    const ranked = this.rank(inSeg, seg);
    this.segmentOrders[seg] = ranked.map((r) => r.carId);
    const cut = spec?.cut ?? 0;
    const out = cut > 0 ? ranked.slice(ranked.length - cut) : [];
    for (const r of out) r.outIn = seg;
    // whoever is still out there drives in; cars on a timed lap that never came back lose it
    for (const r of this.runners) {
      r.lapStart = null;
      r.runs = [];
      if (r.mode !== 'garage') r.mode = 'in';
    }
    events.push({ type: 'segmentEnd', segment: seg, eliminated: out.map((r) => r.carId), tick });
    if (seg + 1 < this.config.segments.length) {
      this.phaseNow = 'break';
      this.breakEnd = tick + this.config.breakTicks;
    } else {
      this.phaseNow = 'over';
      this.final = this.gridOrder();
      events.push({ type: 'over', tick });
    }
  }

  /** Fastest first: by best lap, the earlier of equal times first; cars without a time by their seed. */
  private rank(runners: readonly Runner[], seg: number): Runner[] {
    const seed = this.seedOrder(seg);
    return [...runners].sort((a, b) => {
      const ta = a.best[seg] ?? null;
      const tb = b.best[seg] ?? null;
      if (ta !== null && tb !== null) {
        if (ta !== tb) return ta - tb;
        return (a.bestAt[seg] ?? 0) - (b.bestAt[seg] ?? 0) || a.carId - b.carId;
      }
      if (ta !== null) return -1;
      if (tb !== null) return 1;
      return (seed.get(a.carId) ?? a.carId) - (seed.get(b.carId) ?? b.carId);
    });
  }

  /** Without a time in a segment, a car keeps its place from the segment before (car id in the first). */
  private seedOrder(seg: number): Map<number, number> {
    const seed = new Map<number, number>();
    const before = this.segmentOrders[seg - 1];
    before?.forEach((id, i) => seed.set(id, i - 1000));
    return seed;
  }

  /** Final order: the last segment's order, then the cars knocked out, latest segment first. */
  private gridOrder(): number[] {
    const out: number[] = [];
    for (let s = this.config.segments.length - 1; s >= 0; s--) {
      const order = this.segmentOrders[s] ?? [];
      for (const id of order) {
        const r = this.byId.get(id);
        if (!r) continue;
        const last = s === this.config.segments.length - 1;
        if ((last && r.outIn === null) || r.outIn === s) out.push(id);
      }
    }
    return out;
  }
}
