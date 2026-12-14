import { describe, expect, it } from 'vitest';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import type { SimEvent } from '@/sim/types';
import { WALL_BACK_REACH, WallCollider } from '@/sim/WallCollider';
import type { WallSegment } from '@/world/TrackWalls';

/** A wall along x at height y; `up` = the track side is towards -y. */
const wall = (y: number, up: boolean): WallSegment => ({
  ax: -50,
  ay: y,
  bx: 50,
  by: y,
  nx: 0,
  ny: up ? -1 : 1,
});

const carAt = (y: number, vy: number): Car => {
  const car = new Car(0, FORMULA_SPEC);
  car.place(0, y, 0);
  car.vx = 30;
  car.vy = vy;
  return car;
};

describe('WallCollider', () => {
  // two barriers back to back, 1.6 m apart: the near one faces -y (our track), the far one faces +y
  const walls = new WallCollider([wall(0, true), wall(1.6, false)]);

  it('keeps a car that brushes the front of its wall on its own side', () => {
    const car = carAt(-0.8, 2);
    const events: SimEvent[] = [];
    walls.resolve(car, events);
    expect(car.y).toBeLessThan(0);
    expect(car.y).toBeCloseTo(-(FORMULA_SPEC.width / 2 - 0.05), 5);
  });

  it('does not pull a car that is just past its wall through the wall behind it', () => {
    // one fast step took the centre 0.3 m past the near wall: still within reach of the near wall only
    const car = carAt(0.3, 6);
    walls.resolve(car, []);
    expect(car.y).toBeLessThan(0);
  });

  it('reaches no further behind a wall than the fastest step needs', () => {
    expect(WALL_BACK_REACH).toBeGreaterThan(94 / 120 + 0.05);
    expect(WALL_BACK_REACH).toBeLessThan(1.6);
  });

  it('is deterministic', () => {
    const a = carAt(0.3, 6);
    const b = carAt(0.3, 6);
    walls.resolve(a, []);
    walls.resolve(b, []);
    expect([a.x, a.y, a.vx, a.vy]).toEqual([b.x, b.y, b.vx, b.vy]);
  });
});
