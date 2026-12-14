import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { RaceOrder } from '@/race/RaceOrder';
import { startGrid } from '@/race/StartGrid';
import { Car } from '@/sim/Car';
import { CarCollider } from '@/sim/CarCollider';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

function carAt(id: number, x: number, y: number, vx: number): Car {
  const car = new Car(id, FORMULA_SPEC);
  car.place(x, y, 0);
  car.vx = vx;
  return car;
}

describe('CarCollider', () => {
  it('pushes overlapping cars apart and reports the hit once', () => {
    const a = carAt(0, 0, 0, 20);
    const b = carAt(1, 5, 0, 5);
    const events: SimEvent[] = [];
    new CarCollider().resolve([a, b], events);
    expect(b.x - a.x).toBeGreaterThan(5);
    // the car behind loses speed, the car ahead gains it, and none is created
    expect(a.vx).toBeLessThan(20);
    expect(b.vx).toBeGreaterThan(5);
    expect(a.vx + b.vx).toBeCloseTo(25, 6);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'carHit', carId: 0, otherId: 1 });
  });

  it('leaves cars that do not touch alone', () => {
    const a = carAt(0, 0, 0, 20);
    const b = carAt(1, 0, 2.2, 20);
    const events: SimEvent[] = [];
    new CarCollider().resolve([a, b], events);
    expect([a.x, a.y, b.x, b.y]).toEqual([0, 0, 0, 2.2]);
    expect(events).toHaveLength(0);
  });
});

describe('startGrid', () => {
  it('staggers the cars in two columns, 8 m apart', () => {
    const grid = startGrid(4);
    expect(grid.map((s) => s.back)).toEqual([0, 8, 16, 24]);
    expect(grid.map((s) => Math.sign(s.offset))).toEqual([-1, 1, -1, 1]);
  });
});

describe('RaceOrder', () => {
  it('ranks by distance covered, across the start line', () => {
    const order = new RaceOrder(1000);
    const a = carAt(0, 0, 0, 0);
    const b = carAt(1, 0, 0, 0);
    a.lapDistance = 990;
    b.lapDistance = 980;
    order.update([a, b]);
    expect(order.positionOf(0)).toBe(1);
    a.lapDistance = 5; // crossed the line
    b.lapDistance = 995;
    order.update([a, b]);
    expect(order.positionOf(0)).toBe(1);
    expect(order.positionOf(1)).toBe(2);
    b.lapDistance = 30; // b passes a
    order.update([a, b]);
    expect(order.positionOf(1)).toBe(1);
  });
});

describe('a field of opponents', () => {
  it('races for 40 seconds without hard crashes, and is repeatable', () => {
    const run = (): { hardest: number; state: number[]; slowest: number } => {
      const walls = new TrackWalls(bakuTrack);
      const sim = new Simulation(bakuTrack, new WallCollider(walls.segments));
      const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
      const drivers = startGrid(8).map((slot, i) => {
        sim.addCar(FORMULA_SPEC, 300 - slot.back, slot.offset);
        const style = { pace: 0.9 + ((i * 7) % 10) * 0.009, line: ((i * 5) % 7) * 0.5 - 1.5 };
        return new RaceDriver(bakuTrack, profile, sim.cars, style, SIM_DT);
      });
      const inputs: CarInput[] = [];
      let hardest = 0;
      for (let t = 0; t < 40 / SIM_DT; t++) {
        sim.cars.forEach((car, i) => {
          const input = drivers[i]?.control(car);
          if (input) inputs[i] = input;
        });
        for (const e of sim.step(inputs)) hardest = Math.max(hardest, e.impact);
      }
      return {
        hardest,
        state: sim.cars.flatMap((c) => [c.x, c.y, c.heading]),
        slowest: Math.min(...sim.cars.map((c) => bakuTrack.wrap(c.lapDistance - 300 + 100))),
      };
    };
    const first = run();
    expect(first.hardest).toBeLessThan(12);
    expect(run().state).toEqual(first.state);
    // everyone got going: the last car is well over a kilometre up the road
    expect(first.slowest).toBeGreaterThan(1000);
    console.log('hardest', first.hardest.toFixed(1), 'slowest', first.slowest.toFixed(0));
  });
});
