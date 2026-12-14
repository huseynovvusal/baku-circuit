import { describe, expect, it } from 'vitest';
import { FormationDriver } from '@/ai/FormationDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { WideDriver } from '@/ai/WideDriver';
import { bestLap } from '@/race/classification';
import { LapTimer } from '@/race/LapTimer';
import {
  FORMATION_GREEN_AT,
  FORMATION_SPEED,
  FORMATION_WAIT,
  GREEN_SECONDS,
  LIMITS_PENALTY,
  RaceControl,
  type RaceEvent,
} from '@/race/RaceControl';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { TrackLimits, WHEEL_OUT, type LimitsCheck } from '@/race/TrackLimits';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { MessageQueue, radioLines } from '@/ui/radio';
import { RaceBoard } from '@/ui/RaceBoard';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

const L = 1000;
const HZ = 120;
const DT = 1 / HZ;

/** A car that moves along the lap at a set speed (vx carries the speed race control reads). */
function carAt(id: number, lapDistance: number): Car {
  const car = new Car(id, FORMULA_SPEC);
  car.lapDistance = lapDistance;
  return car;
}

/** Cars on a 1000 m lap, boxes 8 m apart behind the line; `speed` drives them, race control steps along. */
class Harness {
  readonly cars: Car[];
  readonly race: RaceControl;
  readonly events: RaceEvent[] = [];
  tick = 0;

  constructor(
    n: number,
    options: { formation?: boolean; limits?: LimitsCheck; lights?: boolean; laps?: number } = {},
  ) {
    this.cars = Array.from({ length: n }, (_, i) => carAt(i, L - 10 - 8 * i));
    this.race = new RaceControl(
      {
        laps: options.laps ?? 3,
        trackLength: L,
        lineAt: 0,
        dt: DT,
        lights: options.lights === false ? null : new StartLights(9, DT),
        formation: options.formation,
        limits: options.limits ?? null,
      },
      this.cars,
    );
  }

  run(ticks: number, speed: (car: Car, tick: number) => number): void {
    for (let i = 0; i < ticks; i++) {
      const held = this.race.holding(this.tick);
      for (const car of this.cars) {
        const v = held ? 0 : speed(car, this.tick);
        car.vx = v;
        car.lapDistance = (((car.lapDistance + v * DT) % L) + L) % L;
      }
      this.tick++;
      this.events.push(...this.race.step(this.cars, this.tick));
    }
  }

  of<T extends RaceEvent['type']>(type: T): Extract<RaceEvent, { type: T }>[] {
    return this.events.filter((e): e is Extract<RaceEvent, { type: T }> => e.type === type);
  }
}

/** Formation speed rule for the harness: 40 m/s, slowing to stop exactly in the box. */
function toBox(h: Harness): (car: Car) => number {
  return (car) => {
    const left = h.race.formationRemaining(car.id);
    if (left === null) return 0;
    return Math.max(0, Math.min(40, left / DT));
  };
}

describe('StartLights.startingAt', () => {
  it('moves the whole sequence and keeps the seeded hold', () => {
    const a = new StartLights(5, DT);
    const b = a.startingAt(1000);
    expect(b.onTicks).toEqual(a.onTicks.map((t) => t + 1000));
    expect(b.lightsOutTick).toBe(a.lightsOutTick + 1000);
    expect(b.hold).toBe(a.hold);
    expect(b.holding(999)).toBe(true);
    expect(b.litAt(1000 + 120)).toBe(1);
  });
});

describe('formation lap', () => {
  it('holds the cars, shows green, then times the red lights from when the last car parks', () => {
    const h = new Harness(3, { formation: true });
    const green = Math.round(FORMATION_GREEN_AT / DT);
    expect(h.race.phase).toBe('formation');
    expect(h.race.holding(0)).toBe(true);
    expect(h.race.holding(green)).toBe(false);
    expect(h.race.lights).toBeNull();
    expect(h.race.lamps(green - 1).green).toBe(false);
    expect(h.race.lamps(green).green).toBe(true);
    expect(h.race.lamps(green + Math.round(GREEN_SECONDS / DT)).green).toBe(false);
    const drive = toBox(h);
    h.run(HZ * 60, drive);
    expect(h.of('formation')).toEqual([{ type: 'formation', tick: green }]);
    const ready = h.of('gridReady');
    expect(ready).toHaveLength(1);
    const at = ready[0]?.tick ?? 0;
    expect(h.cars.every((c) => h.race.parked(c.id))).toBe(true);
    // back in the boxes, and the formation lap did not count
    expect(h.cars.map((c) => Math.round(c.lapDistance))).toEqual([990, 982, 974]);
    expect(h.of('lap')).toEqual([]);
    const lights = h.race.lights;
    expect(lights?.onTicks[0]).toBe(at + 120);
    expect(h.race.phase).not.toBe('formation');
    expect(h.race.holding(at)).toBe(true);
    expect(h.race.phase).toBe('racing');
  });

  it('starts the race after the formation lap: laps from the line, no jump start for parking', () => {
    const h = new Harness(2, { formation: true });
    const drive = toBox(h);
    h.run(HZ * 120, (car) => (h.race.forming ? drive(car) : 50));
    expect(h.of('lightsOut')).toHaveLength(1);
    expect(h.of('penalty')).toEqual([]);
    const laps = h.of('lap').filter((e) => e.carId === 0);
    const out = h.race.lights?.lightsOutTick ?? 0;
    // car 0 stands 10 m behind the line: lap 1 ends 1010 m after lights out
    expect(laps[0]?.time).toBeCloseTo(1010 / 50, 2);
    expect(laps[0]?.tick).toBeGreaterThan(out);
    expect(h.race.standings().map((s) => s.carId)).toEqual([0, 1]);
  });

  it('gives a car that never parks FORMATION_WAIT after the first one, then starts anyway', () => {
    const h = new Harness(2, { formation: true });
    const drive = toBox(h);
    // car 1 stops for good half way round
    h.run(HZ * 160, (car) =>
      car.id === 1 && car.lapDistance > 400 && car.lapDistance < 600 ? 0 : drive(car),
    );
    const ready = h.of('gridReady')[0];
    expect(h.race.parked(0)).toBe(true);
    expect(h.race.parked(1)).toBe(false);
    expect(ready).toBeDefined();
    // car 0 needs 10 m + 1 lap at up to 40 m/s after the green light, then FORMATION_WAIT
    const parkTick = Math.round(FORMATION_GREEN_AT / DT) + Math.ceil((L / 40) * HZ);
    expect(ready?.tick).toBeGreaterThanOrEqual(parkTick + Math.round(FORMATION_WAIT / DT) - 2);
    expect(ready?.tick).toBeLessThanOrEqual(parkTick + Math.round(FORMATION_WAIT / DT) + 4);
  });

  it('caps the speed and allows no overtaking on the formation lap, and nothing after it', () => {
    const h = new Harness(2, { formation: true });
    h.run(HZ * 2, () => 0);
    const full: CarInput = { steer: 0.1, throttle: 1, brake: 0 };
    const [lead, chaser] = h.cars;
    if (!lead || !chaser) throw new Error('two cars expected');
    // car 1 sits 8 m behind car 0, the car ahead of it in grid order: no throttle
    expect(h.race.limit(chaser, full).throttle).toBe(0);
    expect(h.race.limit(lead, full)).toBe(full);
    lead.vx = FORMATION_SPEED + 1;
    expect(h.race.limit(lead, full).throttle).toBe(0);
    lead.vx = FORMATION_SPEED + 10;
    expect(h.race.limit(lead, full).brake).toBeGreaterThan(0);
    const plain = new Harness(2);
    expect(plain.race.limit(chaser, full)).toBe(full);
  });

  it('parks every car of a Baku grid in its own box without touching a wall', () => {
    const n = 4;
    const track = bakuTrack;
    const play = (): { hits: number; error: number[]; ready: number } => {
      const sim = new Simulation(track, new WallCollider(new TrackWalls(track).segments));
      const profile = new SpeedProfile(track, FORMULA_SPEC);
      const grid = startGrid(n);
      for (const slot of grid)
        sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
      const race = new RaceControl(
        {
          laps: 1,
          trackLength: track.length,
          lineAt: 0,
          dt: SIM_DT,
          lights: new StartLights(1, SIM_DT),
          formation: true,
        },
        sim.cars,
      );
      const drivers = sim.cars.map(
        (car, i) =>
          new FormationDriver(
            track,
            profile,
            sim.cars[i - 1] ?? null,
            { offset: grid[i]?.offset ?? 0, remaining: (c) => race.formationRemaining(c.id) },
            FORMATION_SPEED,
            car.spec,
          ),
      );
      const inputs: CarInput[] = [];
      let hits = 0;
      let ready = -1;
      while (race.forming && sim.time < 400) {
        const held = race.holding(sim.tick);
        sim.cars.forEach((car, i) => {
          const input = drivers[i]?.control(car) ?? { steer: 0, throttle: 0, brake: 0 };
          inputs[i] = held ? { steer: 0, throttle: 0, brake: 0 } : race.limit(car, input);
        });
        hits += sim.step(inputs).filter((e) => e.impact > 1).length;
        for (const e of race.step(sim.cars, sim.tick)) if (e.type === 'gridReady') ready = e.tick;
      }
      const error = sim.cars.map((c, i) => {
        const box = slotCentre(grid[i] ?? { back: 0, offset: 0 }, FORMULA_SPEC.length);
        let d = track.wrap(c.lapDistance - box);
        if (d > track.length / 2) d -= track.length;
        return Math.hypot(d, c.trackOffset - (grid[i]?.offset ?? 0));
      });
      return { hits, error, ready };
    };
    const a = play();
    expect(a.hits).toBe(0);
    expect(a.ready).toBeGreaterThan(0);
    for (const e of a.error) expect(e).toBeLessThan(1);
    expect(play()).toEqual(a);
  });
});

describe('track limits', () => {
  /** Off at "T1" while the car is in 100..120 m and more than 5 m right of the centre. */
  const stub: LimitsCheck = {
    check: (d, offset) => (d > 100 && d < 120 && offset > 5 ? 'T1' : null),
  };

  it('deletes the lap, warns three times, then 5 s, then 5 s every second offence', () => {
    const h = new Harness(1, { limits: stub, lights: false, laps: 20 });
    const [car] = h.cars;
    if (!car) throw new Error('car expected');
    car.trackOffset = 6;
    h.run(HZ * 7 * 20, () => 50);
    const offs = h.of('trackLimits');
    expect(offs.map((e) => e.count)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(offs.map((e) => e.lap)).toEqual([1, 2, 3, 4, 5, 6, 7].slice(0, offs.length));
    expect(offs[0]?.corner).toBe('T1');
    const pens = h.of('penalty');
    expect(pens.map((e) => e.seconds)).toEqual([LIMITS_PENALTY, LIMITS_PENALTY]);
    expect(pens.every((e) => e.reason === 'trackLimits')).toBe(true);
    expect(h.race.offences(0)).toBe(7);
    expect(h.race.deletedLaps(0)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('counts one excursion once and keeps deleted laps out of the fastest lap', () => {
    const h = new Harness(2, { limits: stub, lights: false });
    // car 0 runs wide on lap 2 only and is quicker; car 1 sets the fastest valid lap
    h.run(HZ * 70, (car) => {
      const lap = (h.race.standingOf(car.id)?.laps ?? 0) + 1;
      car.trackOffset = car.id === 0 && lap === 2 ? 6 : 0;
      return car.id === 0 ? (lap === 2 ? 70 : 40) : 50;
    });
    expect(h.of('trackLimits').map((e) => [e.carId, e.lap, e.count])).toEqual([[0, 2, 1]]);
    expect(h.of('penalty')).toEqual([]);
    const fastest = h.race.fastestLap;
    expect(fastest?.carId).toBe(1);
    expect(fastest?.time).toBeCloseTo(L / 50, 2);
    const row = h.race.provisional().find((r) => r.carId === 0);
    expect(row?.bestLap).toBeCloseTo(L / 40, 2);
  });

  it('marks T1, T3, T15 and T16 in Baku; the white line is the edge, all four wheels must be over it', () => {
    const limits = TrackLimits.forTrack(bakuTrack);
    expect(limits.zones.map((z) => z.name)).toEqual(['T1', 'T3', 'T15', 'T16']);
    const t1 = limits.zones[0];
    if (!t1) throw new Error('T1 expected');
    const mid = (t1.from + t1.to) / 2;
    const half = bakuTrack.widthAt(mid) / 2;
    const wide = t1.side * (half - 1.1);
    expect(limits.check(mid, 0)).toBeNull();
    expect(limits.check(mid, wide)).toBe('T1');
    expect(limits.check(mid, -wide)).toBeNull();
    // two wheels over the line is still on track: the car centre needs WHEEL_OUT beyond the line's outside
    expect(limits.check(mid, t1.side * (half - 2.4 - 0.3 + 0.125 + WHEEL_OUT - 0.05))).toBeNull();
    expect(limits.check(mid + 500, wide)).toBeNull();
  });

  it('the wide test driver goes off at every marked corner and hits no wall', () => {
    const track = bakuTrack;
    const sim = new Simulation(track, new WallCollider(new TrackWalls(track).segments));
    const limits = TrackLimits.forTrack(track);
    const car = sim.addCar(FORMULA_SPEC, -40, 0);
    const race = new RaceControl(
      { laps: 1, trackLength: track.length, lineAt: 0, dt: SIM_DT, lights: null, limits },
      sim.cars,
    );
    const driver = new WideDriver(
      track,
      new SpeedProfile(track, FORMULA_SPEC),
      limits.zones,
      FORMULA_SPEC,
    );
    const corners: string[] = [];
    let hits = 0;
    while (race.phase !== 'classified' && sim.time < 200) {
      hits += sim.step([driver.control(car)]).filter((e) => e.impact > 1).length;
      for (const e of race.step(sim.cars, sim.tick))
        if (e.type === 'trackLimits') corners.push(e.corner);
    }
    expect(corners).toEqual(['T1', 'T3', 'T15', 'T16']);
    expect(hits).toBe(0);
  });

  it('leaves deleted laps out of the best lap in the classification', () => {
    expect(bestLap([100, 190, 285])).toBe(90);
    expect(bestLap([100, 190, 285], [2])).toBe(95);
    expect(bestLap([100], [1])).toBeNull();
  });

  it('a deleted lap on the lap timer is shown but is not a best', () => {
    const timer = new LapTimer(L, [L / 3, (2 * L) / 3]);
    let t = 0;
    const drive = (metres: number, speed: number): void => {
      for (let d = 0; d < metres; d += speed * DT) {
        t += DT;
        timer.update((((990 + speed * t) % L) + L) % L, t);
      }
    };
    timer.update(990, 0);
    drive(1010, 50);
    expect(timer.times.best).toBeCloseTo(20, 2);
    timer.deleteLap();
    drive(1000, 50);
    expect(timer.times.lastDeleted).toBe(true);
    expect(timer.times.best).toBeCloseTo(20, 2);
  });
});

describe('sector colours on the timing board', () => {
  const run = (board: RaceBoard, starts: number[], speeds: number[], seconds: number): void => {
    for (let i = 0; i <= seconds * 60; i++) {
      const t = i / 60;
      board.observe(
        starts.map((d, id) => ({ id, lapDistance: (((d + (speeds[id] ?? 0) * t) % L) + L) % L })),
        t,
      );
    }
  };

  it('purple for the best of the session, green for a personal best, yellow otherwise', () => {
    const board = new RaceBoard(L);
    expect(board.sectorColours(0)).toEqual([null, null, null]);
    // car 0 is quicker everywhere: purple; car 1 drives the same times every lap, each its own best: green
    run(board, [990, 900], [60, 50], 50);
    expect(board.sectorColours(0)).toEqual(['purple', 'purple', 'purple']);
    expect(board.sectorColours(1)).toEqual(['green', 'green', 'green']);
  });

  it('times laps from the race line and leaves a deleted lap out of the fastest lap', () => {
    const board = new RaceBoard(L, 500);
    // the line is at 500 m: car 0 crosses it at 0.4 s, car 1 at 0.75 s; car 0's first lap is deleted
    const at = (t: number): { id: number; lapDistance: number }[] => [
      { id: 0, lapDistance: (480 + 50 * t) % L },
      { id: 1, lapDistance: (470 + 40 * t) % L },
    ];
    for (let i = 0; i <= 60; i++) board.observe(at(i / 60), i / 60);
    board.deleteLap(0);
    for (let i = 61; i <= 30 * 60; i++) board.observe(at(i / 60), i / 60);
    expect(board.fastestId).toBe(1);
    expect(board.fastestLap).toBeCloseTo(25, 2);
  });
});

describe('radio', () => {
  const ctx = { playerId: 3, code: (id: number) => ['AAA', 'BBB', 'CCC', 'DDD'][id] ?? '???' };

  it('the engineer warns the player, race control names any car', () => {
    const mine = radioLines(
      { type: 'trackLimits', carId: 3, corner: 'T1', count: 2, lap: 4, tick: 0 },
      ctx,
    );
    expect(mine).toEqual([
      { from: 'control', text: 'DDD · T1 · DÖVRƏ 4 VAXTI SİLİNDİ' },
      { from: 'engineer', text: 'Trek limiti, T1. Xəbərdarlıq 2/3.' },
    ]);
    const other = radioLines(
      { type: 'trackLimits', carId: 1, corner: 'T15', count: 1, lap: 2, tick: 0 },
      ctx,
    );
    expect(other).toHaveLength(1);
    expect(
      radioLines({ type: 'penalty', carId: 3, seconds: 5, reason: 'trackLimits', tick: 0 }, ctx)[0]
        ?.from,
    ).toBe('engineer');
    expect(
      radioLines({ type: 'penalty', carId: 1, seconds: 5, reason: 'trackLimits', tick: 0 }, ctx),
    ).toEqual([]);
    expect(radioLines({ type: 'fastestLap', carId: 3, lap: 1, time: 100, tick: 0 }, ctx)).toEqual(
      [],
    );
    expect(
      radioLines({ type: 'fastestLap', carId: 3, lap: 5, time: 104.5, tick: 0 }, ctx)[0]?.text,
    ).toBe('Ən sürətli dövrə, 1:44.500! Belə davam.');
  });

  it('shows messages one after another and drops old news', () => {
    const q = new MessageQueue<string>(4, 6);
    q.push('a', 10);
    q.push('b', 10);
    q.push('c', 10);
    expect(q.at(9)).toBeNull();
    expect(q.at(10)).toBe('a');
    expect(q.at(14.5)).toBe('b');
    // 'c' would wait 8 s: dropped
    expect(q.at(18.5)).toBeNull();
  });
});
