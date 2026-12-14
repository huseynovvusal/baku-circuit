import { describe, expect, it } from 'vitest';
import { Car } from '@/sim/Car';
import { CarPhysics } from '@/sim/CarPhysics';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT } from '@/sim/Simulation';
import {
  FULL_GAP,
  MAX_GAP,
  TOW_DRAG,
  towDragFactor,
  updateSlipstream,
  wakeOf,
} from '@/sim/Slipstream';

const LEN = FORMULA_SPEC.length;

/** A car at (x, y) heading east at a speed. */
function carAt(id: number, x: number, y: number, speed: number, heading = 0): Car {
  const car = new Car(id, FORMULA_SPEC);
  car.place(x, y, heading);
  car.vx = Math.cos(heading) * speed;
  car.vy = Math.sin(heading) * speed;
  return car;
}

/** A follower `gap` metres from the leader's tail to its own nose, `side` metres across. */
function pair(gap: number, speed: number, side = 0): [Car, Car] {
  const leader = carAt(0, 0, 0, speed);
  const follower = carAt(1, -(gap + LEN), side, speed);
  return [leader, follower];
}

describe('wakeOf', () => {
  it('is full close behind at speed and fades to nothing at one second', () => {
    const v = 80;
    expect(wakeOf(...pair(5, v))).toBe(1);
    expect(wakeOf(...pair(FULL_GAP * v - 0.1, v))).toBe(1);
    const mid = wakeOf(...pair(0.65 * v, v));
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
    expect(wakeOf(...pair(MAX_GAP * v + 1, v))).toBe(0);
  });

  it('gets weaker the further back the follower is', () => {
    const v = 80;
    let prev = Infinity;
    for (let gap = 10; gap <= 80; gap += 5) {
      const w = wakeOf(...pair(gap, v));
      expect(w).toBeLessThanOrEqual(prev);
      prev = w;
    }
    expect(prev).toBe(0);
  });

  it('is a cone: weaker off the axis, nothing beside it', () => {
    const v = 80;
    const straight = wakeOf(...pair(10, v, 0));
    const off = wakeOf(...pair(10, v, 1));
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(straight);
    expect(wakeOf(...pair(10, v, 3))).toBe(0);
    // further back the cone is wider
    expect(wakeOf(...pair(40, v, 1.6))).toBeGreaterThan(0);
  });

  it('gives nothing to the car ahead, to a car alongside, or at low speed', () => {
    const [leader, follower] = pair(10, 80);
    expect(wakeOf(follower, leader)).toBe(0);
    expect(wakeOf(carAt(0, 0, 0, 80), carAt(1, 0, 2.2, 80))).toBe(0);
    expect(wakeOf(...pair(3, 10))).toBe(0);
  });

  it('gives nothing to a car pointing the other way', () => {
    const leader = carAt(0, 0, 0, 80);
    const against = carAt(1, -15, 0, 80, Math.PI);
    expect(wakeOf(leader, against)).toBe(0);
  });
});

describe('updateSlipstream', () => {
  it('sets each car the strongest wake it sits in', () => {
    const a = carAt(0, 0, 0, 80);
    const b = carAt(1, -LEN - 10, 0, 80);
    const c = carAt(2, -2 * LEN - 50, 0, 80);
    updateSlipstream([a, b, c]);
    expect(a.tow).toBe(0);
    expect(b.tow).toBe(1);
    // car c is about 0.7 s behind b and further from a: it takes b's wake
    expect(c.tow).toBeCloseTo(wakeOf(b, c), 9);
    expect(c.tow).toBeGreaterThan(0);
  });
});

describe('tow in the car physics', () => {
  it('lowers drag by TOW_DRAG at full wake', () => {
    expect(towDragFactor(0)).toBe(1);
    expect(towDragFactor(1)).toBeCloseTo(1 - TOW_DRAG, 12);
    expect(towDragFactor(5)).toBeCloseTo(1 - TOW_DRAG, 12);
  });

  it('a towed car pulls up to the car ahead on a straight and goes faster at the top', () => {
    const physics = new CarPhysics();
    const flat = { steer: 0, throttle: 1, brake: 0 };
    const [leader, follower] = pair(15, 75);
    const cars = [leader, follower];
    const startGap = leader.x - follower.x;
    for (let i = 0; i < 6 * 120; i++) {
      updateSlipstream(cars);
      for (const c of cars) physics.step(c, flat, 1, SIM_DT);
    }
    expect(leader.x - follower.x).toBeLessThan(startGap - 3);
    expect(follower.speed).toBeGreaterThan(leader.speed);
  });

  it('is deterministic', () => {
    const run = (): number[] => {
      const physics = new CarPhysics();
      const cars = [carAt(0, 0, 0, 70), carAt(1, -20, 0.4, 72), carAt(2, -45, -0.6, 74)];
      for (let i = 0; i < 600; i++) {
        updateSlipstream(cars);
        for (const c of cars)
          physics.step(c, { steer: 0.01 * c.id, throttle: 1, brake: 0 }, 1, SIM_DT);
      }
      return cars.flatMap((c) => [c.x, c.y, c.tow]);
    };
    expect(run()).toEqual(run());
  });
});
