import { describe, expect, it } from 'vitest';
import {
  knockoutCut,
  parseGrid,
  raceGridOrder,
  sessionSegments,
  type SegmentSpec,
} from '@/race/Session';
import { SessionControl, type SessionConfig, type SessionEvent } from '@/race/SessionControl';
import { lapEstimates, planRuns, type LapEstimates } from '@/race/SessionPlan';

const L = 1000;
const DT = 1 / 20;
const EXIT = 100;
const ENTRY = 900;

describe('session formats', () => {
  it('cuts a quarter of the field after Q1 and Q2', () => {
    expect([20, 22, 16, 10, 4, 3, 1].map(knockoutCut)).toEqual([5, 6, 4, 3, 1, 0, 0]);
  });

  it('builds Q1/Q2/Q3 for a full field and one session for a tiny one', () => {
    const ko = sessionSegments('qualifying', 'knockout', 20, 1 / 120);
    expect(ko.map((s) => [s.name, s.cut])).toEqual([
      ['Q1', 5],
      ['Q2', 5],
      ['Q3', 0],
    ]);
    expect(ko[0]?.ticks).toBe(10 * 60 * 120);
    expect(sessionSegments('qualifying', 'knockout', 2, 1 / 120).map((s) => s.name)).toEqual(['Q']);
    expect(sessionSegments('qualifying', 'short', 20, 1 / 120).map((s) => s.name)).toEqual(['Q']);
    expect(sessionSegments('practice', 'short', 20, 1 / 120)[0]?.pushLaps).toBe(3);
  });

  it('turns a qualifying order into a full race grid', () => {
    expect(raceGridOrder([3, 1, 3, 9, 0], 5)).toEqual([3, 1, 0, 2, 4]);
    expect(raceGridOrder([], 3)).toEqual([0, 1, 2]);
    expect(parseGrid('4, 0,x,7')).toEqual([4, 0, 7]);
    expect(parseGrid('quali')).toBeNull();
    expect(parseGrid(null)).toBeNull();
  });
});

const EST: LapEstimates = { push: 20, out: 25, inLap: 25 };

describe('run plan', () => {
  it('plans two runs when there is time, the last one ending before the flag', () => {
    const runs = planRuns(200, EST, 2, 5, 1);
    expect(runs).toHaveLength(2);
    const last = runs[1] ?? 0;
    // the flying lap starts before the flag
    expect(last + EST.out).toBeLessThan(200);
    expect(runs[0]).toBeLessThan(20);
  });

  it('plans one late run in a short segment and repeats runs in practice', () => {
    const one = planRuns(80, EST, 0, 5, 1);
    expect(one).toHaveLength(1);
    expect((one[0] ?? 0) + EST.out).toBeLessThan(80);
    expect(planRuns(400, EST, 0, 5, 3, true).length).toBeGreaterThanOrEqual(3);
  });

  it('gives every car of a 20-car field two runs in a 10-minute Q1 at Baku lap times', () => {
    const baku: LapEstimates = { push: 124.6, out: 129.6, inLap: 132.5 };
    for (let rank = 0; rank < 19; rank++) {
      const runs = planRuns(600, baku, rank, 19, 1);
      expect(runs).toHaveLength(2);
      expect((runs[1] ?? 0) + baku.out).toBeLessThan(600 - 10);
    }
    // the 8-minute Q3: one late run
    expect(planRuns(480, baku, 0, 9, 1)).toHaveLength(1);
  });

  it('estimates laps from a speed profile', () => {
    const speeds = new Float64Array(100).fill(50);
    const e = lapEstimates(speeds, 10, 100, 900);
    expect(e.push).toBeCloseTo(20 * 1.075, 6);
    expect(e.out).toBeGreaterThan(e.push * 0.8);
    expect(e.inLap).toBeGreaterThan(0);
  });
});

interface Sim {
  pos: number;
  garage: boolean;
}

/**
 * Cars on a 1000 m lap moved by a speed rule: full speed on flying laps, `cruise` of it on out- and in-laps. The session's
 * release and park events put a car at the pit exit or take it off the lap.
 */
class Harness {
  readonly session: SessionControl;
  readonly cars: { id: number; lapDistance: number }[];
  readonly sims: Sim[];
  readonly events: SessionEvent[] = [];
  tick = 0;

  constructor(
    readonly speeds: readonly number[],
    segments: readonly SegmentSpec[],
    humans: readonly number[] = [],
    repeatRuns = false,
    private readonly cruise = 0.7,
  ) {
    this.cars = speeds.map((_, id) => ({ id, lapDistance: 950 }));
    this.sims = speeds.map(() => ({ pos: 950, garage: true }));
    const config: SessionConfig = {
      segments,
      trackLength: L,
      lineAt: 0,
      pitEntry: ENTRY,
      pitExit: EXIT,
      dt: DT,
      humans,
      estimates: EST,
      repeatRuns,
      breakTicks: 40,
    };
    this.session = new SessionControl(
      config,
      this.cars.map((c) => c.id),
    );
  }

  run(ticks: number, onEvent?: (e: SessionEvent) => void): void {
    for (let i = 0; i < ticks; i++) {
      this.cars.forEach((car, k) => {
        const sim = this.sims[k];
        if (!sim || sim.garage) return;
        const mode = this.session.modeOf(car.id);
        const v = (this.speeds[k] ?? 0) * (mode === 'push' ? 1 : this.cruise);
        sim.pos = (sim.pos + v * DT) % L;
        car.lapDistance = sim.pos;
      });
      this.tick++;
      for (const e of this.session.step(this.cars, this.tick)) {
        this.events.push(e);
        onEvent?.(e);
        const sim = this.sims[e.type === 'release' || e.type === 'park' ? e.carId : -1];
        const car = this.cars[e.type === 'release' || e.type === 'park' ? e.carId : -1];
        if (!sim || !car) continue;
        if (e.type === 'release') {
          sim.garage = false;
          sim.pos = car.lapDistance = EXIT;
        } else if (e.type === 'park') {
          sim.garage = true;
          sim.pos = car.lapDistance = 950;
        }
      }
    }
  }

  runToEnd(limit = 200000): void {
    let n = 0;
    while (this.session.phase !== 'over' && n < limit) {
      this.run(1);
      n++;
    }
  }
}

const seg = (name: string, seconds: number, cut = 0, pushLaps = 1): SegmentSpec => ({
  name,
  ticks: Math.round(seconds / DT),
  cut,
  pushLaps,
});

describe('a timed session', () => {
  it('orders the field by best lap and gives the grid', () => {
    // car 2 is fastest, then 0, 3, 1
    const h = new Harness([50, 40, 60, 45], [seg('Q', 200)]);
    h.runToEnd();
    expect(h.session.phase).toBe('over');
    expect(h.session.results).toEqual([2, 0, 3, 1]);
    const laps = h.events.filter((e) => e.type === 'lap');
    expect(laps.length).toBeGreaterThanOrEqual(4);
    for (const e of laps)
      if (e.type === 'lap') expect(e.time).toBeCloseTo(L / (h.speeds[e.carId] ?? 1), 1);
    const rows = h.session.standings();
    expect(rows.map((r) => r.carId)).toEqual([2, 0, 3, 1]);
    expect(rows[0]?.gap).toBe(0);
    expect(rows[1]?.gap).toBeCloseTo(L / 50 - L / 60, 1);
    expect(h.events.some((e) => e.type === 'chequered')).toBe(true);
  });

  it('times laps inside the tick, not at tick boundaries', () => {
    const h = new Harness([47], [seg('Q', 120)], [], false, 1);
    h.runToEnd();
    const lap = h.events.find((e) => e.type === 'lap');
    expect(lap?.type === 'lap' ? lap.time : 0).toBeCloseTo(L / 47, 6);
  });

  it('knocks out the slowest after Q1 and Q2 and grids Q3 first', () => {
    const speeds = [40, 41, 42, 43, 44, 45, 46, 47];
    const cut = knockoutCut(speeds.length);
    const h = new Harness(speeds, [seg('Q1', 200, cut), seg('Q2', 200, cut), seg('Q3', 200)]);
    const ends: number[][] = [];
    h.run(1);
    h.runToEnd();
    for (const e of h.events) if (e.type === 'segmentEnd') ends.push([...e.eliminated]);
    expect(ends).toEqual([[1, 0], [3, 2], []]);
    expect(h.session.results).toEqual([7, 6, 5, 4, 3, 2, 1, 0]);
    // knocked-out cars never leave the garage again
    const q2Start = h.events.find((e) => e.type === 'segmentStart' && e.segment === 1)?.tick ?? 0;
    const late = h.events
      .filter((e) => e.type === 'release' && e.tick > q2Start)
      .map((e) => (e.type === 'release' ? e.carId : -1));
    expect(late).not.toContain(0);
    expect(late).not.toContain(1);
    const rows = h.session.standings();
    expect(rows.map((r) => r.eliminated)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);
  });

  it('marks the drop zone while a knockout segment runs', () => {
    const h = new Harness([40, 50, 60, 55], [seg('Q1', 300, 1), seg('Q2', 300)]);
    h.run(Math.round(150 / DT));
    const rows = h.session.standings();
    expect(rows.filter((r) => r.dropZone)).toHaveLength(1);
    expect(rows.at(-1)?.dropZone).toBe(true);
  });

  it('counts a lap begun before the flag and starts none after it', () => {
    const h = new Harness([50], [seg('Q', 60)], [0]);
    h.runToEnd();
    const end = 60 / DT;
    const laps = h.events.filter((e) => e.type === 'lap');
    // the human runs from the start: out-lap to 900 m at 35 m/s, then flying laps of 20 s
    const last = laps.at(-1);
    expect(last?.tick).toBeGreaterThan(end);
    const starts = laps.map((e) => (e.type === 'lap' ? e.tick * DT - e.time : 0));
    for (const s of starts) expect(s).toBeLessThan(60);
    h.run(2000);
    const park = h.events.find((e) => e.type === 'park');
    expect(park?.tick).toBeGreaterThan(last?.tick ?? 0);
  });

  it('keeps a deleted lap out of the order', () => {
    const h = new Harness([50, 45], [seg('Q', 200)]);
    let deleted = false;
    h.run(1);
    while (h.session.phase !== 'over') {
      h.run(1);
      if (!deleted && h.session.modeOf(0) === 'push') {
        h.session.deleteLap(0);
        deleted = true;
      }
    }
    const laps0 = h.events.filter((e) => e.type === 'lap' && e.carId === 0);
    expect(laps0[0]?.type === 'lap' && laps0[0].valid).toBe(false);
    expect(h.events.some((e) => e.type === 'lapDeleted' && e.carId === 0)).toBe(true);
    const row0 = h.session.standings().find((r) => r.carId === 0);
    // only laps that were not deleted count
    expect(row0?.laps).toBe(laps0.filter((e) => e.type === 'lap' && e.valid).length);
  });

  it('sends a human out at once and benches the car when called in', () => {
    const h = new Harness([50, 50], [seg('Q', 300)], [0]);
    h.run(2);
    expect(h.session.modeOf(0)).toBe('out');
    h.run(400);
    h.session.callIn(0);
    h.run(1);
    expect(h.session.modeOf(0)).toBe('garage');
    h.run(2000);
    expect(h.session.modeOf(0)).toBe('garage');
  });

  it('lets only one car out of the pit exit at a time', () => {
    const h = new Harness([50, 50, 50, 50], [seg('P', 600, 0, 3)], [], true);
    h.run(Math.round(600 / DT));
    const ticks = h.events.filter((e) => e.type === 'release').map((e) => e.tick);
    expect(new Set(ticks).size).toBe(ticks.length);
  });

  it('replays the same way', () => {
    const go = (): string => {
      const h = new Harness([44, 51, 47, 49, 46], [seg('Q1', 150, 1), seg('Q2', 150)]);
      h.runToEnd();
      return JSON.stringify(h.events);
    };
    expect(go()).toBe(go());
  });
});
