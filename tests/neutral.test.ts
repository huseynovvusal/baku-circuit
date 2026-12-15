import { describe, expect, it } from 'vitest';
import {
  Neutralisation,
  type FlagEvent,
  type FlagOffence,
  type ForcedIncident,
  type NeutralRunner,
} from '@/race/Neutralisation';
import { RaceControl, type RaceEvent } from '@/race/RaceControl';
import { incidentOption } from '@/scenes/gameScene';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { gridCardDue, gridCardOrder, restartCard, type GridSource } from '@/ui/BroadcastCards';
import { radioLines } from '@/ui/radio';
import { bakuTrack } from '@/world/baku';

const DT = 1 / 120;
const L = bakuTrack.length;
const PACE = 60;

/** Cars driven along the lap at a speed rule; race control's flag rules followed every step. */
class Harness {
  readonly cars: Car[];
  readonly flags: Neutralisation;
  readonly events: FlagEvent[] = [];
  readonly offences: FlagOffence[] = [];
  readonly progress: number[];
  tick = 0;

  constructor(n: number, forced: ForcedIncident | null = null) {
    this.flags = new Neutralisation(
      { track: bakuTrack, lane: null, pace: () => PACE, forced },
      DT,
      L,
    );
    this.flags.setPosts(Array.from({ length: 20 }, (_, i) => i * 300));
    this.cars = Array.from({ length: n }, (_, i) => new Car(i, FORMULA_SPEC));
    // a 30 m queue, the leader 1000 m into the lap
    this.progress = this.cars.map((_, i) => 1000 - 30 * i);
    this.place();
  }

  private place(speeds?: readonly number[]): void {
    this.cars.forEach((car, i) => {
      car.lapDistance = bakuTrack.wrap(this.progress[i] ?? 0);
      car.trackOffset = 0;
      car.vx = speeds?.[i] ?? 0;
      car.vy = 0;
    });
  }

  runners(): NeutralRunner[] {
    return this.cars.map((car, i) => {
      const p = this.progress[i] ?? 0;
      return { car, progress: p, laps: Math.floor(p / L), running: true };
    });
  }

  /** Run for some seconds; `speed(i, t)` is m/s along the lap at race time t. */
  run(seconds: number, speed: (i: number, t: number) => number = () => 40): void {
    const ticks = Math.round(seconds / DT);
    for (let k = 0; k < ticks; k++) {
      const t = this.tick * DT;
      const v = this.cars.map((_, i) => speed(i, t));
      v.forEach((s, i) => (this.progress[i] = (this.progress[i] ?? 0) + s * DT));
      this.place(v);
      this.tick++;
      const out = this.flags.step(
        this.runners(),
        this.tick,
        { racing: true, finishing: false, raceTime: this.tick * DT, raceLaps: 10 },
        [],
      );
      this.events.push(...out.events);
      this.offences.push(...out.offences);
    }
  }

  states(): string[] {
    return this.events.flatMap((e) => (e.type === 'trackState' ? [e.state] : []));
  }
}

describe('marshal sectors', () => {
  it('starts a sector at each post and wraps round the lap', () => {
    const h = new Harness(1);
    expect(h.flags.sectorCount).toBe(20);
    expect(h.flags.sectorAt(10)).toBe(0);
    expect(h.flags.sectorAt(650)).toBe(2);
    expect(h.flags.sectorAt(L - 1)).toBe(19);
    expect(h.flags.sectorAt(L + 310)).toBe(1);
  });
});

describe('incidents', () => {
  it('a forced yellow shows yellow in its sector and the one before, then clears', () => {
    const h = new Harness(3, { at: 2000, time: 1, type: 'yellow' });
    h.run(3);
    expect(h.events.some((e) => e.type === 'incident')).toBe(true);
    const s = h.flags.sectorAt(2000);
    expect(h.flags.sectorFlag(s)).not.toBe('none');
    expect(h.flags.sectorFlag(s - 1)).toBe('yellow');
    expect(h.flags.state).toBe('green');
    h.run(40);
    expect(h.flags.sectorFlag(s)).toBe('none');
  });

  it('a car stopped on the track brings out a yellow with its number', () => {
    const h = new Harness(3);
    // car 2 stops 10 s in
    h.run(20, (i, t) => (i === 2 && t > 10 ? 0 : 40));
    const incident = h.events.find((e) => e.type === 'incident');
    expect(incident).toMatchObject({ type: 'incident', carId: 2 });
    const sector = h.flags.sectorAt(h.cars[2]?.lapDistance ?? 0);
    expect(h.flags.sectorFlag(sector)).toBe('double');
  });

  it('no incident while everyone keeps moving', () => {
    const h = new Harness(4);
    h.run(30);
    expect(h.events).toEqual([]);
    expect(h.offences).toEqual([]);
  });
});

describe('virtual safety car', () => {
  it('runs VSC, VSC ENDING, then green; no passing meanwhile', () => {
    const h = new Harness(3, { at: 3000, time: 1, type: 'vsc' });
    h.run(2);
    expect(h.flags.state).toBe('vsc');
    expect(h.flags.mayPass(1)).toBe(false);
    const car = h.cars[0];
    if (!car) throw new Error('no car');
    expect(h.flags.delta(0, car, h.progress[0] ?? 0)).not.toBeNull();
    h.run(40);
    expect(h.states()).toEqual(['vsc', 'vscEnding', 'green']);
    expect(h.flags.mayPass(1)).toBe(true);
    // racing again: one restart event, with the green state
    const restarts = h.events.filter((e) => e.type === 'restart');
    const green = h.events.find((e) => e.type === 'trackState' && e.state === 'green');
    expect(restarts).toEqual([{ type: 'restart', kind: 'vsc', tick: green?.tick }]);
  });

  it('a lap under the VSC is never the fastest lap nor a best', () => {
    const cars = [0, 1].map((i) => {
      const car = new Car(i, FORMULA_SPEC);
      car.lapDistance = 1000 - 30 * i;
      return car;
    });
    const race = new RaceControl(
      {
        laps: 5,
        trackLength: L,
        lineAt: 0,
        dt: DT,
        lights: null,
        neutral: {
          track: bakuTrack,
          lane: null,
          pace: () => PACE,
          forced: { at: 3000, time: 1, type: 'vsc' },
        },
      },
      cars,
    );
    const events: RaceEvent[] = [];
    let wasNeutral = false;
    // the first (short) lap sees the VSC; the second is a full one at the same speed
    for (let tick = 1; tick <= Math.round(330 / DT); tick++) {
      for (const car of cars) {
        car.lapDistance = bakuTrack.wrap(car.lapDistance + 40 * DT);
        car.vx = 40;
      }
      events.push(...race.step(cars, tick));
      wasNeutral ||= race.neutralised;
    }
    expect(wasNeutral).toBe(true);
    expect(race.neutralised).toBe(false);
    expect(race.lastRestart?.kind).toBe('vsc');
    expect(race.neutralLaps(0)).toEqual([1]);
    const fastest = events.filter((e) => e.type === 'fastestLap');
    expect(fastest.map((e) => [e.carId, e.lap])).toEqual([[0, 2]]);
    const best = race.provisional().find((r) => r.carId === 0)?.bestLap ?? 0;
    expect(best).toBeCloseTo(L / 40, 1);
  });

  it('without a pit lane the safety car and the red flag fall back to the VSC', () => {
    for (const type of ['sc', 'red'] as const) {
      const h = new Harness(2, { at: 3000, time: 1, type });
      h.run(2);
      expect(h.flags.state).toBe('vsc');
    }
  });
});

describe('passing under neutralisation', () => {
  /** Car 1 passes car 0 at t = 4 s (VSC from 1 s); with `back`, it lets car 0 by again at 5 s. */
  const passRun = (back: boolean): Harness => {
    const h = new Harness(2, { at: 3000, time: 1, type: 'vsc' });
    h.run(12, (i, t) => {
      if (i === 0) return 30;
      if (t > 4 && t < 6) return 50; // gains 40 m on a 30 m gap
      if (back && t >= 6 && t < 8) return 10; // drops 40 m again
      return 30;
    });
    return h;
  };

  it('a pass not given back costs ten seconds', () => {
    const h = passRun(false);
    expect(h.offences).toEqual([{ carId: 1, seconds: 10, reason: 'safetyCar' }]);
  });

  it('a pass given back within three seconds costs nothing', () => {
    const h = passRun(true);
    expect(h.offences).toEqual([]);
  });

  it('the car passed may take its place back without a penalty', () => {
    const h = new Harness(2, { at: 3000, time: 1, type: 'vsc' });
    // car 1 nips ahead, then car 0 retakes the place: the retake is no offence of car 0's
    h.run(12, (i, t) => {
      if (i === 0) return t > 6 && t < 8 ? 50 : 30;
      return t > 4 && t < 6 ? 50 : 30;
    });
    expect(h.offences.filter((o) => o.carId === 0)).toEqual([]);
  });
});

describe('incident URL', () => {
  it('reads lap metres, seconds and the response', () => {
    expect(incidentOption('1500@40', 'red')).toEqual({
      incident: { at: 1500, time: 40, type: 'red' },
    });
    expect(incidentOption('200.5@3', null)).toEqual({
      incident: { at: 200.5, time: 3, type: 'sc' },
    });
    expect(incidentOption('x@3', 'vsc')).toEqual({});
    expect(incidentOption(null, 'vsc')).toEqual({});
  });
});

describe('race control radio', () => {
  const ctx = { playerId: 0, code: (id: number) => ['ABC', 'DEF'][id] ?? '???' };

  it('names the flag state in Azerbaijani', () => {
    const lines = radioLines({ type: 'trackState', state: 'sc', resumption: false, tick: 1 }, ctx);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.map((l) => l.text).join(' ')).toMatch(/TƏHLÜKƏSİZLİK|SC/);
  });

  it('says the red-flag restart is a standing start', () => {
    const lines = radioLines(
      { type: 'trackState', state: 'suspended', resumption: false, tick: 1 },
      ctx,
    );
    expect(lines.map((l) => l.text).join(' ')).toMatch(/yerindən start/);
    const lineUp = radioLines(
      { type: 'trackState', state: 'scIn', resumption: true, tick: 1 },
      ctx,
    );
    expect(lineUp.map((l) => l.text).join(' ')).toMatch(/YERİNDƏN START/);
  });

  it('calls the restart and shows its card for a few seconds', () => {
    expect(radioLines({ type: 'restart', kind: 'sc', tick: 1 }, ctx).length).toBe(1);
    expect(restartCard('standing', 0.5)).toBe('YERİNDƏN START');
    expect(restartCard('vsc', 3.9)).toBe('VSC BİTDİ');
    expect(restartCard('sc', 4.1)).toBeNull();
    expect(restartCard('sc', -1)).toBeNull();
  });

  it('the grid card lists the restart grid after a red flag, not the start grid', () => {
    // the card used to be filled once, at the start: a standing restart showed the original grid
    expect(gridCardDue('grid', null, 0)).toBe(true);
    expect(gridCardDue('lights', 0, 0)).toBe(false);
    expect(gridCardDue('grid', 0, 1)).toBe(true);
    expect(gridCardDue('lights', 1, 1)).toBe(false);
    expect(gridCardDue('racing', 0, 1)).toBe(false);
    // the start grid: running order; the restart grid: race order by box, a retired car left out
    const start: GridSource = {
      standings: () => [3, 1, 2].map((carId) => ({ carId, status: 'running' })),
      restartPlace: () => null,
      restarting: false,
      restartCount: 0,
    };
    expect(gridCardOrder(start)).toEqual([3, 1, 2]);
    const boxes = new Map([
      [2, 0],
      [3, 1],
    ]);
    const restart: GridSource = {
      standings: () =>
        [3, 2, 1].map((carId) => ({ carId, status: carId === 1 ? 'dnf' : 'running' })),
      restartPlace: (id) => boxes.get(id) ?? null,
      restarting: true,
      restartCount: 1,
    };
    expect(gridCardOrder(restart)).toEqual([2, 3]);
  });

  it('announces a sector yellow', () => {
    const lines = radioLines({ type: 'sectorFlag', sector: 6, flag: 'yellow', tick: 1 }, ctx);
    expect(lines.map((l) => l.text)).toContain('SARI BAYRAQ · SEKTOR 7');
  });
});
