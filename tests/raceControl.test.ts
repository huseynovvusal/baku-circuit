import { describe, expect, it } from 'vitest';
import { bestLap, classify, POINTS, type CarRecord } from '@/race/classification';
import { RaceControl, type RaceEvent } from '@/race/RaceControl';
import { lapsForShare, raceLaps } from '@/race/raceDistance';
import { StartLights } from '@/race/StartLights';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';

const L = 1000;
const HZ = 120;
const DT = 1 / HZ;

describe('race distance', () => {
  it('rounds a share of the 51-lap race up to whole laps', () => {
    expect([10, 25, 50, 100].map((p) => lapsForShare(p))).toEqual([6, 13, 26, 51]);
  });

  it('takes laps over dist, clamps nonsense to the full race', () => {
    expect(raceLaps(3, 50)).toBe(3);
    expect(raceLaps(null, 25)).toBe(13);
    expect(raceLaps(null, null)).toBe(51);
    expect(raceLaps(0, null)).toBe(51);
    expect(raceLaps(1, null)).toBe(1);
  });
});

/** Cars standing on a grid behind the line at lap metre 0, 8 m apart, then driven by a speed rule. */
class Harness {
  readonly cars: Car[];
  readonly race: RaceControl;
  readonly lights: StartLights | null;
  readonly events: RaceEvent[] = [];
  tick = 0;

  constructor(n: number, laps: number, withLights = true) {
    this.cars = Array.from({ length: n }, (_, i) => {
      const car = new Car(i, FORMULA_SPEC);
      car.lapDistance = L - 10 - 8 * i;
      return car;
    });
    this.lights = withLights ? new StartLights(42, DT) : null;
    this.race = new RaceControl(
      { laps, trackLength: L, lineAt: 0, dt: DT, lights: this.lights },
      this.cars,
    );
  }

  /** Run ticks; `speed(car, tick)` is m/s along the lap (held at 0 while the lights hold, unless `creep`). */
  run(
    ticks: number,
    speed: (car: Car, tick: number) => number,
    creep?: (car: Car) => number,
  ): void {
    for (let i = 0; i < ticks; i++) {
      const held = this.race.holding(this.tick);
      for (const car of this.cars) {
        const v = held ? (creep?.(car) ?? 0) : speed(car, this.tick);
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

describe('RaceControl', () => {
  it('goes grid, lights, racing at the StartLights ticks and announces lights out once', () => {
    const h = new Harness(3, 2);
    const lights = h.lights;
    if (!lights) throw new Error('lights expected');
    expect(h.race.phase).toBe('grid');
    h.run((lights.onTicks[0] ?? 0) + 1, () => 50);
    expect(h.race.phase).toBe('lights');
    h.run(lights.lightsOutTick - h.tick, () => 50);
    expect(h.race.phase).toBe('racing');
    expect(h.of('lightsOut')).toEqual([{ type: 'lightsOut', tick: lights.lightsOutTick }]);
    // nobody moved while the lights held
    expect(h.cars.map((c) => c.lapDistance)).toEqual([990, 982, 974]);
    expect(h.of('penalty')).toEqual([]);
  });

  it('shows the flag to the first car to complete the distance; the others finish their lap', () => {
    // car 0 is fastest; car 2 so slow that it is lapped
    const speeds = [60, 55, 25];
    const h = new Harness(3, 2);
    h.run(HZ * 120, (c) => speeds[c.id] ?? 0);
    expect(h.of('chequered')).toHaveLength(1);
    expect(h.of('chequered')[0]?.carId).toBe(0);
    expect(h.race.phase).toBe('classified');
    expect(h.of('finished').map((e) => [e.carId, e.position])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    const rows = h.race.results ?? [];
    expect(rows.map((r) => r.carId)).toEqual([0, 1, 2]);
    expect(rows.map((r) => r.laps)).toEqual([2, 2, 1]);
    // 90 % of 2 laps rounds down to 1: the lapped car is classified
    expect(rows.map((r) => r.points)).toEqual([25, 18, 15]);
    expect(rows[2]?.classified).toBe(true);
    expect(rows[2]?.gap).toEqual({ kind: 'laps', laps: 1 });
    // winner covered 2 laps from 10 m behind the line at 60 m/s: 2010 m
    expect(rows[0]?.time).toBeCloseTo(2010 / 60, 2);
    const gap = rows[1]?.gap;
    expect(gap?.kind).toBe('time');
    if (gap?.kind === 'time') expect(gap.seconds).toBeCloseTo(2018 / 55 - 2010 / 60, 2);
    expect(rows[0]?.bestLap).toBeCloseTo(1000 / 60, 2);
  });

  it('counts a lap only over the line, with the crossing time inside the tick', () => {
    const h = new Harness(1, 3, false);
    h.run(HZ * 45, () => 77.7);
    const laps = h.of('lap');
    expect(laps.map((e) => e.lap)).toEqual([1, 2, 3]);
    laps.forEach((e, k) => {
      expect(e.time).toBeCloseTo((10 + (k + 1) * L) / 77.7, 6);
    });
  });

  it('gives a car that creeps out of its box before lights out a 5 s penalty, applied in the result', () => {
    const h = new Harness(2, 1);
    // car 1 creeps; both then run the same speed, so car 1 ends up 8 m behind on the road
    h.run(
      HZ * 60,
      () => 60,
      (c) => (c.id === 1 ? 0.6 : 0),
    );
    const pen = h.of('penalty');
    expect(pen).toHaveLength(1);
    expect(pen[0]).toMatchObject({ carId: 1, seconds: 5, reason: 'jumpStart' });
    const rows = h.race.results ?? [];
    expect(rows.map((r) => r.carId)).toEqual([0, 1]);
    expect(rows[1]?.penalty).toBe(5);
    const gap = rows[1]?.gap;
    expect(gap?.kind === 'time' ? gap.seconds : NaN).toBeGreaterThan(5);
  });

  it('a time penalty can drop a car behind one that finished just after it', () => {
    const h = new Harness(2, 1, false);
    h.race.addPenalty(0, 5);
    // car 0 starts 8 m ahead at the same speed: 0.13 s ahead on the road, 4.87 s behind after the penalty
    h.run(HZ * 30, () => 60);
    expect(h.of('penalty')).toHaveLength(1);
    expect(h.of('finished')[0]).toMatchObject({ carId: 0, position: 1 });
    expect(h.race.results?.map((r) => r.carId)).toEqual([1, 0]);
  });

  it('retired cars drop to the back and score nothing when short of 90 %', () => {
    const h = new Harness(3, 3, false);
    h.run(HZ * 20, () => 60);
    h.race.retire(0);
    h.run(HZ * 60, (c) => (c.id === 0 ? 0 : 60));
    expect(h.of('retired')).toHaveLength(1);
    const rows = h.race.results ?? [];
    expect(rows.map((r) => r.carId)).toEqual([1, 2, 0]);
    expect(rows[2]?.status).toBe('dnf');
    expect(rows[2]?.points).toBe(0);
    expect(h.race.standings().map((s) => s.carId)).toEqual([1, 2, 0]);
  });

  it('closes the results when a car never reaches the line', () => {
    const h = new Harness(2, 1, false);
    // car 1 stops for good half way round
    h.run(HZ * 200, (c) => (c.id === 1 && c.lapDistance > 400 && c.lapDistance < 900 ? 0 : 60));
    expect(h.race.phase).toBe('classified');
    expect(h.race.results?.map((r) => [r.carId, r.status])).toEqual([
      [0, 'finished'],
      [1, 'running'],
    ]);
  });

  it('is the same race for the same inputs', () => {
    const play = (): string => {
      const h = new Harness(5, 2);
      h.run(HZ * 80, (c, t) => 40 + c.id * 3 + 10 * Math.sin(t / 97 + c.id));
      return JSON.stringify([h.events, h.race.results]);
    };
    expect(play()).toEqual(play());
  });
});

describe('classify', () => {
  const rec = (carId: number, lineTimes: number[], extra: Partial<CarRecord> = {}): CarRecord => ({
    carId,
    laps: lineTimes.length,
    lineTimes,
    penalty: 0,
    status: 'finished',
    progress: lineTimes.length * L,
    ...extra,
  });

  it('scores 25-18-15-12-10-8-6-4-2-1 and nothing below tenth', () => {
    const records = Array.from({ length: 12 }, (_, i) => rec(i, [10, 20 + i]));
    expect(classify(records).map((r) => r.points)).toEqual([...POINTS, 0, 0]);
  });

  it('orders by laps, then time plus penalties', () => {
    const rows = classify([rec(0, [10, 20], { penalty: 3 }), rec(1, [10, 22]), rec(2, [10])]);
    expect(rows.map((r) => r.carId)).toEqual([1, 0, 2]);
    expect(rows[1]?.gap).toEqual({ kind: 'time', seconds: 1 });
  });

  it('best lap counts the first lap from race time 0', () => {
    expect(bestLap([30, 55, 81])).toBe(25);
    expect(bestLap([])).toBeNull();
  });
});
