import { describe, expect, it } from 'vitest';
import { AutoDriver } from '@/ai/AutoDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { Car } from '@/sim/Car';
import { CarPhysics } from '@/sim/CarPhysics';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, SIM_HZ, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

const FLAT_OUT: CarInput = { steer: 0, throttle: 1, brake: 0 };
const BRAKE: CarInput = { steer: 0, throttle: 0, brake: 1 };

function run(car: Car, input: CarInput, seconds: number): void {
  const physics = new CarPhysics();
  for (let i = 0; i < seconds * SIM_HZ; i++) physics.step(car, input, 1, SIM_DT);
}

describe('CarPhysics', () => {
  it('reaches 100 km/h in 2 to 3 seconds', () => {
    const car = new Car(0, FORMULA_SPEC);
    const physics = new CarPhysics();
    let t = 0;
    while (car.speed < 100 / 3.6 && t < 10) {
      physics.step(car, FLAT_OUT, 1, SIM_DT);
      t += SIM_DT;
    }
    expect(t).toBeGreaterThan(2);
    expect(t).toBeLessThan(3);
  });

  it('tops out between 330 and 350 km/h', () => {
    const car = new Car(0, FORMULA_SPEC);
    run(car, FLAT_OUT, 40);
    expect(car.speed * 3.6).toBeGreaterThan(330);
    expect(car.speed * 3.6).toBeLessThan(350);
  });

  it('stops from 300 km/h in 80 to 130 m', () => {
    const car = new Car(0, FORMULA_SPEC);
    car.vx = 300 / 3.6;
    const physics = new CarPhysics();
    for (let i = 0; i < 5 * SIM_HZ && car.speed > 0.5; i++) physics.step(car, BRAKE, 1, SIM_DT);
    expect(car.speed).toBeLessThanOrEqual(0.5);
    expect(car.x).toBeGreaterThan(80);
    expect(car.x).toBeLessThan(130);
  });

  it('backs up slowly when the brake is held at a standstill', () => {
    const car = new Car(0, FORMULA_SPEC);
    run(car, BRAKE, 4);
    expect(car.forwardSpeed).toBeLessThan(-3);
    expect(car.forwardSpeed).toBeGreaterThanOrEqual(-FORMULA_SPEC.reverseSpeed);
  });

  it('turns right with right steering and corners harder at speed', () => {
    const lateralG = (speed: number): number => {
      const car = new Car(0, FORMULA_SPEC);
      car.vx = speed;
      run(car, { steer: 1, throttle: 0.5, brake: 0 }, 0.6);
      expect(car.heading).toBeGreaterThan(0);
      return (car.speed * Math.abs(car.yawRate)) / 9.81;
    };
    const slow = lateralG(25);
    const fast = lateralG(70);
    expect(slow).toBeGreaterThan(1.5);
    expect(slow).toBeLessThan(3);
    expect(fast).toBeGreaterThan(slow + 1);
  });

  it('is deterministic', () => {
    const drive = (): Car => {
      const car = new Car(0, FORMULA_SPEC);
      const physics = new CarPhysics();
      for (let i = 0; i < 600; i++)
        physics.step(
          car,
          { steer: Math.sin(i / 40), throttle: 1, brake: i % 200 > 150 ? 1 : 0 },
          1,
          SIM_DT,
        );
      return car;
    };
    expect(drive()).toEqual(drive());
  });
});

describe('WallCollider', () => {
  const wall = new WallCollider([{ ax: 0, ay: 5, bx: 200, by: 5, nx: 0, ny: -1 }]);

  it('stops a car going through the wall and reports the hit', () => {
    const car = new Car(0, FORMULA_SPEC);
    car.place(50, 0, 0.5);
    car.vx = 30 * Math.cos(0.5);
    car.vy = 30 * Math.sin(0.5);
    const physics = new CarPhysics();
    const events: SimEvent[] = [];
    for (let i = 0; i < SIM_HZ; i++) {
      physics.step(car, { steer: 0, throttle: 0, brake: 0 }, 1, SIM_DT);
      wall.resolve(car, events);
      expect(car.y).toBeLessThan(5);
    }
    expect(events.length).toBeGreaterThan(0);
    expect(events[0]?.impact).toBeGreaterThan(5);
    expect(car.speed).toBeLessThan(30);
  });

  it('leaves a car alone that is clear of the wall', () => {
    const car = new Car(0, FORMULA_SPEC);
    car.place(50, 0, 0);
    car.vx = 30;
    const events: SimEvent[] = [];
    wall.resolve(car, events);
    expect(events).toHaveLength(0);
    expect([car.x, car.y, car.vx]).toEqual([50, 0, 30]);
  });
});

describe('TrackWalls', () => {
  const walls = new TrackWalls(bakuTrack);

  it('keeps both barriers outside the asphalt all the way round', () => {
    for (const line of [walls.left, walls.right])
      for (const p of line) {
        const pos = bakuTrack.locate(p[0], p[1]);
        expect(Math.abs(pos.offset)).toBeGreaterThan(bakuTrack.widthAt(pos.d) / 2 - 0.3);
      }
  });

  it('narrows to 7.6 m in the castle section', () => {
    expect(bakuTrack.widthAt(2800)).toBeCloseTo(7.6);
    expect(bakuTrack.widthAt(1000)).toBe(12);
  });
});

describe('AutoDriver on Baku', () => {
  it('drives a full lap inside the barriers without a heavy hit', () => {
    const sim = new Simulation(bakuTrack, new WallCollider(new TrackWalls(bakuTrack).segments));
    const car = sim.addCar(FORMULA_SPEC, 0);
    const driver = new AutoDriver(bakuTrack, new SpeedProfile(bakuTrack, FORMULA_SPEC));
    let travelled = 0;
    let last = car.lapDistance;
    let worst = 0;
    let top = 0;
    while (travelled < bakuTrack.length && sim.time < 200) {
      for (const e of sim.step([driver.control(car)])) worst = Math.max(worst, e.impact);
      const step = car.lapDistance - last;
      travelled += step < -bakuTrack.length / 2 ? step + bakuTrack.length : step;
      last = car.lapDistance;
      top = Math.max(top, car.speed);
    }
    expect(travelled).toBeGreaterThanOrEqual(bakuTrack.length);
    expect(worst).toBeLessThan(8);
    expect(sim.time).toBeLessThan(140);
    expect(top * 3.6).toBeGreaterThan(300);
  });
});
