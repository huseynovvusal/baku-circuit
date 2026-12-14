import { describe, expect, it } from 'vitest';
import { RaceOrder } from '@/race/RaceOrder';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { Car } from '@/sim/Car';
import { CarCollider } from '@/sim/CarCollider';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { bakuTrack } from '@/world/baku';
import type { SimEvent } from '@/sim/types';
import { runRace, type RaceResult } from '../tools/ai/raceRun';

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

  it('stands each car in its painted box, front wing just behind the box line', () => {
    const [pole, second] = startGrid(2);
    if (!pole || !second) throw new Error('grid');
    // box i has its front line at -6 - 8i lap metres
    expect(slotCentre(pole, 5.6) + 2.8).toBeLessThan(-6);
    expect(slotCentre(pole, 5.6) + 2.8).toBeGreaterThan(-6.5);
    expect(slotCentre(second, 5.6) - slotCentre(pole, 5.6)).toBeCloseTo(-8);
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
  it('races off the grid for 60 seconds without hard contact, and is repeatable', () => {
    const run = (): RaceResult =>
      runRace(bakuTrack, { cars: 10, laps: 9, startAt: 0, maxTime: 60 });
    const first = run();
    const carHits = first.hits.filter((h) => h.kind === 'car').map((h) => h.impact);
    const wallHits = first.hits.filter((h) => h.kind === 'wall').map((h) => h.impact);
    expect(Math.max(0, ...carHits)).toBeLessThan(4);
    expect(Math.max(0, ...wallHits)).toBeLessThan(3);
    expect(first.stuckTime).toBe(0);
    expect(first.backwards).toBeLessThan(1);
    expect(run().state).toEqual(first.state);
  });
});
