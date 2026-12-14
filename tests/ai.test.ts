import { describe, expect, it } from 'vitest';
import { chooseLine, laneTaken, passSide, SIDE_GAP } from '@/ai/linePlan';
import {
  brakeModel,
  brakingDistance,
  entrySpeed,
  envelope,
  followSpeed,
  pedals,
} from '@/ai/speedPlan';
import { carToFollow, type Neighbour } from '@/ai/traffic';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';

const brakes = brakeModel(FORMULA_SPEC, 0.68);

function other(id: number, gap: number, offset: number, speed = 40): Neighbour {
  return { car: new Car(id, FORMULA_SPEC), gap, offset, speed };
}

describe('speed planning', () => {
  it('entry speed and braking distance are inverses', () => {
    const v = entrySpeed(20, 120, brakes);
    expect(v).toBeGreaterThan(20);
    expect(brakingDistance(v, 20, brakes)).toBeCloseTo(120, 6);
    expect(entrySpeed(20, 0, brakes)).toBe(20);
  });

  it('the envelope brakes for the slowest point ahead in time', () => {
    const limit = (s: number): number => (s >= 100 ? 20 : 90);
    const allowed = envelope(limit, brakes, 200, 4);
    expect(allowed).toBeCloseTo(entrySpeed(20, 100, brakes), 6);
  });

  it('a follower slows for a lead that is braking hard, and backs off when too close', () => {
    const plan = (): number => 80;
    const calm = followSpeed({ room: 20, speed: 60, decel: 0, plan }, brakes, 200, 4);
    const braking = followSpeed({ room: 20, speed: 60, decel: 40, plan }, brakes, 200, 4);
    expect(braking).toBeLessThan(calm);
    expect(followSpeed({ room: -2, speed: 30, decel: 0, plan }, brakes, 200, 4)).toBeLessThan(30);
  });

  it('brakes progressively, softly at low speed and with lock on', () => {
    const base = { steer: 0, urgent: false, spec: FORMULA_SPEC };
    const light = pedals({ ...base, v: 40, target: 39, targetAhead: 38 });
    const hard = pedals({ ...base, v: 40, target: 30, targetAhead: 25 });
    expect(light.brake).toBeGreaterThan(0);
    expect(light.brake).toBeLessThan(hard.brake);
    expect(hard.brake).toBeLessThanOrEqual(0.78);
    const turning = pedals({ ...base, v: 40, target: 30, targetAhead: 25, steer: 1 });
    expect(turning.brake).toBeLessThan(hard.brake);
    expect(pedals({ ...base, v: 40, target: 50, targetAhead: 50 }).throttle).toBe(1);
  });
});

describe('lines and passing', () => {
  const room = { left: 4.3, right: 4.3 };

  it('passes on the side with room that nobody else uses', () => {
    expect(passSide(0, 2, room)).toBe(-1);
    expect(passSide(0, -2, room)).toBe(1);
    expect(passSide(0, 0, room, (at) => at > 0)).toBe(-1);
    expect(passSide(0, 0, { left: 2, right: 2 })).toBe(0);
  });

  it('holds its line beside a car instead of turning in on it', () => {
    const line = chooseLine({
      current: -1.5,
      home: 1,
      room,
      beside: [other(1, 0.5, 1.5)],
      pass: null,
    });
    expect(line).toBeLessThanOrEqual(1.5 - SIDE_GAP);
  });

  it('moves over only as far as clears the car being passed', () => {
    const target = other(1, 15, 0);
    const line = chooseLine({ current: 0, home: 0, room, beside: [], pass: { target, side: 1 } });
    expect(line).toBeCloseTo(SIDE_GAP);
  });

  it('follows the nearest car ahead in its own lane only', () => {
    const around = [other(1, 20, 3), other(2, 30, 0.5), other(3, -5, 0)];
    expect(carToFollow(around, [0], 2.4)?.car.id).toBe(2);
    expect(laneTaken(around, 2, 3, 2.4, 0, 25)).toBe(true);
    expect(laneTaken(around, 1, 3, 2.4, 0, 25)).toBe(false);
  });
});
