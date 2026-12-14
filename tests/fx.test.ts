import { describe, expect, it } from 'vitest';
import { CarEffects } from '@/fx/CarEffects';
import { MarkTrail } from '@/fx/MarkTrail';
import { ParticleKind } from '@/fx/ParticleKind';
import { ParticleSystem } from '@/fx/ParticleSystem';
import { SkidMarks } from '@/fx/SkidMarks';
import { readTyres, type TyreSignals } from '@/fx/TyreSignals';
import { FORMULA_WHEELS, Wheel } from '@/fx/WheelLayout';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_HZ, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent, WallHitEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

interface Stamp {
  x: number;
  y: number;
  size: number;
  colour: string;
}

const COAST: CarInput = { steer: 0, throttle: 0, brake: 0 };
const BODY = 0xd8342b;
const ACCENT = 0xf6c42d;

/** A car moving along +x at `speed`, with no tyre trouble unless the test adds some. */
function carAt(speed: number, id = 0): Car {
  const car = new Car(id, FORMULA_SPEC);
  car.vx = car.forwardSpeed = speed;
  return car;
}

/** Move a car along its velocity for `seconds`, calling `each` after every frame of length dt. */
function glide(car: Car, seconds: number, dt: number, each: () => void): void {
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i++) {
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    each();
  }
}

function effects(seed = 7, capacity = 1024): { fx: CarEffects; stamps: Stamp[] } {
  const stamps: Stamp[] = [];
  const fx = new CarEffects({
    seed,
    capacity,
    stamp: (x, y, size, colour) => stamps.push({ x, y, size, colour }),
  });
  fx.setLivery(0, BODY, ACCENT);
  return { fx, stamps };
}

/** A hit on a wall that runs along x just right of the car (y is down, so the normal points to -y). */
function hit(car: Car, impact: number, slide = 30): WallHitEvent {
  return { type: 'wallHit', carId: car.id, x: car.x, y: car.y + 1, nx: 0, ny: -1, impact, slide };
}

function spawnOne(p: ParticleSystem, kind: ParticleKind, vz: number, life: number, z = 0): number {
  return p.spawn(kind, 0, 0, z, 2, 0, vz, life, 0.125, 0, 0xffffff);
}

describe('ParticleSystem', () => {
  it('never holds more than its capacity and recycles the slots', () => {
    const p = new ParticleSystem(16);
    for (let i = 0; i < 16; i++) spawnOne(p, ParticleKind.Smoke, 0, 1);
    p.update(0.25);
    for (let i = 0; i < 100; i++) {
      spawnOne(p, ParticleKind.Smoke, 0, 2);
      p.update(0.001);
      expect(p.count).toBeLessThanOrEqual(16);
    }
    expect(p.count).toBe(16);
    expect(p.spawned).toBe(116);
    expect(p.recycled).toBe(100);
    // each newcomer pushed out the particle closest to the end of its life: only the latest 16 are left
    const lives = Array.from(p.life.subarray(0, p.count)).sort((a, b) => a - b);
    expect(lives[0]).toBeCloseTo(2 - 0.016, 4);
    expect(lives[15]).toBeCloseTo(2 - 0.001, 4);
    // once they are gone, the same slots take new particles without recycling anything
    p.update(3);
    expect(p.count).toBe(0);
    for (let i = 0; i < 16; i++) spawnOne(p, ParticleKind.Chip, 3, 5);
    expect(p.count).toBe(16);
    expect(p.recycled).toBe(100);
  });

  it('adds nothing for a life of zero', () => {
    const p = new ParticleSystem(4);
    expect(spawnOne(p, ParticleKind.Spark, 1, 0)).toBe(-1);
    expect(p.count).toBe(0);
  });

  it('lets particles die when their time is up', () => {
    const p = new ParticleSystem(8);
    spawnOne(p, ParticleKind.Smoke, 0.5, 0.5);
    spawnOne(p, ParticleKind.Smoke, 0.5, 1.5);
    p.update(0.6);
    expect(p.count).toBe(1);
    p.update(1);
    expect(p.count).toBe(0);
  });

  it('makes smoke grow, rise and slow down', () => {
    const p = new ParticleSystem(4);
    p.spawn(ParticleKind.Smoke, 0, 0, 0.2, 5, 0, 1, 2, 0.25, 1, 0xffffff);
    p.update(0.5);
    expect(p.size[0]).toBeCloseTo(0.75, 3);
    expect(p.z[0]).toBeGreaterThan(0.5);
    expect(p.vx[0]).toBeLessThan(2.5);
    expect(p.vx[0]).toBeGreaterThan(0);
  });

  it('pulls a spark down, bounces it once and removes it at the second touch', () => {
    const p = new ParticleSystem(4);
    spawnOne(p, ParticleKind.Spark, 4, 5);
    let top = 0;
    let bounced = -1;
    let t = 0;
    while (p.count > 0 && t < 5) {
      p.update(1 / 120);
      t += 1 / 120;
      if (p.count === 0) break;
      top = Math.max(top, p.z[0] ?? 0);
      if (bounced < 0 && p.bounces[0] === 1) {
        bounced = t;
        expect(p.vz[0]).toBeGreaterThan(0);
      }
      expect(p.z[0]).toBeGreaterThanOrEqual(0);
    }
    // up at 4 m/s under 16 m/s^2: half a metre high, back down after half a second
    expect(top).toBeGreaterThan(0.4);
    expect(top).toBeLessThan(0.55);
    expect(bounced).toBeGreaterThan(0.45);
    expect(bounced).toBeLessThan(0.56);
    // gone at the second landing, long before its five seconds are over
    expect(t).toBeGreaterThan(bounced);
    expect(t).toBeLessThan(1.2);
  });

  it('lets a chip bounce, come to rest on the road and lie there until it fades', () => {
    const p = new ParticleSystem(4);
    spawnOne(p, ParticleKind.Chip, 5, 4, 0.5);
    p.update(0.3);
    expect(p.z[0]).toBeGreaterThan(0.5);
    expect(p.resting[0]).toBe(0);
    p.update(2.2);
    expect(p.count).toBe(1);
    expect(p.bounces[0]).toBeGreaterThanOrEqual(2);
    expect(p.resting[0]).toBe(1);
    expect(p.z[0]).toBe(0);
    const restX = p.x[0];
    expect(restX).toBeGreaterThan(0.5);
    p.update(1);
    expect(p.x[0]).toBe(restX);
    p.update(1);
    expect(p.count).toBe(0);
  });

  it('removes dust when it lands', () => {
    const p = new ParticleSystem(4);
    spawnOne(p, ParticleKind.Dust, 2, 5, 0.05);
    p.update(0.1);
    expect(p.count).toBe(1);
    p.update(0.4);
    expect(p.count).toBe(0);
  });

  it('moves particles the same way at 30 and at 240 frames a second', () => {
    const land = (fps: number): number => {
      const p = new ParticleSystem(4);
      spawnOne(p, ParticleKind.Chip, 6, 10, 0.3);
      for (let i = 0; i < 3 * fps; i++) p.update(1 / fps);
      expect(p.resting[0]).toBe(1);
      return p.x[0] ?? 0;
    };
    expect(land(30)).toBeCloseTo(land(240), 1);
  });
});

describe('MarkTrail', () => {
  it('stamps every spacing metres however the path is cut into moves', () => {
    const count = (pieces: number): Stamp[] => {
      const stamps: Stamp[] = [];
      const pen = new MarkTrail(0.125);
      pen.moveTo(0, 0, 2, 'k', (x, y, size, colour) => stamps.push({ x, y, size, colour }));
      for (let i = 1; i <= pieces; i++)
        pen.moveTo((10 * i) / pieces, 0, 2, 'k', (x, y, size, colour) =>
          stamps.push({ x, y, size, colour }),
        );
      return stamps;
    };
    const coarse = count(7);
    const fine = count(1000);
    expect(coarse.length).toBe(81);
    expect(fine.length).toBe(81);
    coarse.forEach((s, i) => {
      expect(s.x).toBeCloseTo(i * 0.125, 6);
      expect(s.x).toBeCloseTo(fine[i]?.x ?? NaN, 6);
    });
  });

  it('draws nothing while the pen is up and does not join across a jump', () => {
    const stamps: Stamp[] = [];
    const put = (x: number, y: number, size: number, colour: string): void => {
      stamps.push({ x, y, size, colour });
    };
    const pen = new MarkTrail(0.125);
    pen.moveTo(0, 0, 2, null, put);
    pen.moveTo(5, 0, 2, null, put);
    expect(stamps).toHaveLength(0);
    pen.moveTo(6, 0, 2, 'k', put);
    expect(stamps[0]?.x).toBeCloseTo(5, 6);
    const before = stamps.length;
    pen.moveTo(500, 0, 2, 'k', put);
    expect(stamps.length).toBe(before);
  });
});

describe('SkidMarks', () => {
  const sliding: TyreSignals = { slide: 1, lock: 0, spin: 0 };

  /** A car sliding a little over 30 m along x (not a whole number of gaps), marks updated every dt seconds. */
  function slide(dt: number): Stamp[] {
    const stamps: Stamp[] = [];
    const marks = new SkidMarks((x, y, size, colour) => stamps.push({ x, y, size, colour }));
    const car = carAt(20.05);
    marks.update(car, sliding);
    glide(car, 1.5, dt, () => {
      marks.update(car, sliding);
    });
    return stamps;
  }

  it('leaves the same marks at any frame rate', () => {
    const at30 = slide(1 / 30);
    const at60 = slide(1 / 60);
    const at120 = slide(1 / 120);
    // 30 m at one stamp per 0.125 m, four wheels
    expect(at60.length).toBe(4 * 241);
    expect(at30.length).toBe(at60.length);
    expect(at120.length).toBe(at60.length);
    const rearLeft = (stamps: Stamp[]): number[] =>
      stamps.filter((s) => Math.abs(s.y + 0.75) < 1e-6).map((s) => s.x);
    const a = rearLeft(at30);
    const b = rearLeft(at120);
    expect(a.length).toBe(241);
    a.forEach((x, i) => {
      expect(x).toBeCloseTo(b[i] ?? NaN, 5);
      if (i > 0) expect(x - (a[i - 1] ?? 0)).toBeCloseTo(0.125, 5);
    });
  });

  it('puts the marks under the four tyres', () => {
    const stamps = slide(1 / 60);
    const rows = [...new Set(stamps.map((s) => s.y.toFixed(2)))].sort();
    expect(rows).toEqual(['-0.75', '-0.81', '0.75', '0.81']);
    // rear axle 2.06 m behind the centre, front axle 1.56 m ahead: a 3.6 m wheelbase
    const first = (y: number): number =>
      Math.min(...stamps.filter((s) => Math.abs(s.y - y) < 1e-6).map((s) => s.x));
    expect(first(0.81) - first(0.75)).toBeCloseTo(3.62, 2);
  });

  it('marks the rears for wheelspin, the fronts for a lock-up and nothing when all is well', () => {
    const car = carAt(20);
    const level = (wheel: Wheel, tyres: TyreSignals): number => SkidMarks.level(wheel, car, tyres);
    const spin: TyreSignals = { slide: 0, lock: 0, spin: 1 };
    const lock: TyreSignals = { slide: 0, lock: 1, spin: 0 };
    const fine: TyreSignals = { slide: 0, lock: 0, spin: 0 };
    expect(level(Wheel.RearLeft, spin)).toBeGreaterThan(0);
    expect(level(Wheel.FrontLeft, spin)).toBe(0);
    expect(level(Wheel.FrontRight, lock)).toBeGreaterThan(0);
    expect(level(Wheel.RearRight, lock)).toBe(0);
    for (const w of [Wheel.RearLeft, Wheel.RearRight, Wheel.FrontLeft, Wheel.FrontRight])
      expect(level(w, fine)).toBe(0);
    // turning right, the right front is the inside wheel and marks harder
    car.steer = 0.6;
    const half: TyreSignals = { slide: 0, lock: 0.3, spin: 0 };
    expect(level(Wheel.FrontRight, half)).toBeGreaterThan(level(Wheel.FrontLeft, half));
  });

  it('knows where the wheels are when the car is turned', () => {
    // heading south (y down): the nose points to +y and the right side to -x
    const h = Math.PI / 2;
    expect(FORMULA_WHEELS.worldX(Wheel.FrontRight, 10, h)).toBeCloseTo(10 - 0.81, 6);
    expect(FORMULA_WHEELS.worldY(Wheel.FrontRight, 20, h)).toBeCloseTo(20 + 1.56, 6);
    expect(FORMULA_WHEELS.worldX(Wheel.RearLeft, 10, h)).toBeCloseTo(10 + 0.75, 6);
    expect(FORMULA_WHEELS.worldY(Wheel.RearLeft, 20, h)).toBeCloseTo(20 - 2.06, 6);
  });
});

describe('readTyres', () => {
  const read = (car: Car, input: CarInput): TyreSignals =>
    readTyres(car, input, { slide: 0, lock: 0, spin: 0 });

  it('reports nothing for a car at a steady speed', () => {
    for (const speed of [10, 50, 90])
      expect(read(carAt(speed), { steer: 0, throttle: 0.4, brake: 0 })).toEqual({
        slide: 0,
        lock: 0,
        spin: 0,
      });
  });

  it('sees wheelspin off the line and none at speed', () => {
    const flat: CarInput = { steer: 0, throttle: 1, brake: 0 };
    expect(read(carAt(0), flat).spin).toBe(1);
    expect(read(carAt(12), flat).spin).toBeGreaterThan(0.3);
    expect(read(carAt(40), flat).spin).toBe(0);
    expect(read(carAt(3), { steer: 0, throttle: 0.5, brake: 0 }).spin).toBe(0);
  });

  it('sees a lock-up under full braking at low speed, not at top speed', () => {
    const stamp: CarInput = { steer: 0, throttle: 0, brake: 1 };
    const slow = carAt(30);
    slow.brakeBite = 1;
    const fast = carAt(85);
    fast.brakeBite = 1;
    expect(read(slow, stamp).lock).toBe(1);
    expect(read(fast, stamp).lock).toBe(0);
    expect(read(slow, { steer: 0, throttle: 0, brake: 0.5 }).lock).toBe(0);
  });

  it('sees a slide only when the car really travels sideways', () => {
    const car = carAt(30);
    car.slide = 1;
    car.sideSpeed = 1.5;
    expect(read(car, COAST).slide).toBe(0);
    car.sideSpeed = -9;
    expect(read(car, COAST).slide).toBe(1);
  });
});

describe('CarEffects', () => {
  it('emits nothing for a car driving straight at a steady speed', () => {
    const { fx, stamps } = effects();
    const car = carAt(60);
    const input: CarInput = { steer: 0, throttle: 0.5, brake: 0 };
    glide(car, 5, 1 / 60, () => {
      fx.update([car], [input], [], 1 / 60);
    });
    expect(fx.particles.spawned).toBe(0);
    expect(fx.particles.count).toBe(0);
    expect(stamps).toHaveLength(0);
    expect(fx.takeShake(0)).toBe(0);
  });

  it('answers a wall hit with sparks, debris in the car colours, a mark and a shake', () => {
    const { fx, stamps } = effects();
    const car = carAt(30);
    fx.update([car], [COAST], [], 1 / 60);
    expect(fx.particles.count).toBe(0);
    fx.update([car], [COAST], [hit(car, 16)], 1 / 60);
    const p = fx.particles;
    expect(p.countOf(ParticleKind.Spark)).toBeGreaterThan(10);
    expect(p.countOf(ParticleKind.Chip)).toBeGreaterThan(8);
    expect(p.countOf(ParticleKind.Smoke)).toBeGreaterThan(0);
    const chipColours = new Set<number>();
    for (let i = 0; i < p.count; i++)
      if (p.kind[i] === ParticleKind.Chip) chipColours.add(p.colour[i] ?? 0);
    expect(chipColours.has(BODY)).toBe(true);
    expect(chipColours.has(ACCENT)).toBe(true);
    expect(stamps.length).toBeGreaterThan(5);
    // every piece is thrown onto the track, away from the wall (its normal points to -y)
    for (let i = 0; i < p.count; i++)
      if (p.kind[i] === ParticleKind.Chip) expect(p.vy[i]).toBeLessThan(0);
    expect(fx.takeShake(0)).toBeGreaterThan(0.5);
    expect(fx.takeShake(0)).toBe(0);
  });

  it('scales the burst and the shake with the impact', () => {
    const burst = (impact: number): { particles: number; shake: number; big: number } => {
      const { fx } = effects();
      const car = carAt(30);
      fx.update([car], [COAST], [hit(car, impact)], 1 / 60);
      const p = fx.particles;
      let big = 0;
      for (let i = 0; i < p.count; i++)
        if (p.kind[i] === ParticleKind.Chip && (p.size[i] ?? 0) > 0.3) big++;
      return { particles: p.spawned, shake: fx.takeShake(0), big };
    };
    const tap = burst(2);
    const knock = burst(8);
    const crash = burst(20);
    expect(tap.particles).toBeGreaterThan(0);
    expect(knock.particles).toBeGreaterThan(tap.particles * 2);
    expect(crash.particles).toBeGreaterThan(knock.particles * 1.5);
    expect(knock.shake / tap.shake).toBeCloseTo(4, 5);
    expect(crash.shake).toBe(1);
    expect(tap.shake).toBeLessThan(0.15);
    // large pieces only come off in a heavy hit
    expect(knock.big).toBe(0);
    expect(crash.big).toBeGreaterThanOrEqual(2);
  });

  it('keeps the shake of each car apart', () => {
    const { fx } = effects();
    const a = carAt(30, 0);
    const b = carAt(30, 1);
    b.y = 50;
    fx.update([a, b], [COAST, COAST], [hit(b, 10)], 1 / 60);
    expect(fx.takeShake(0)).toBe(0);
    expect(fx.takeShake(1)).toBeGreaterThan(0);
  });

  it('showers sparks while the car grinds along the wall it hit, and stops when it leaves', () => {
    const { fx, stamps } = effects();
    const car = carAt(40);
    // flank against a wall along x: the body circles have a radius of 0.95 m
    const wallY = car.y + 0.95;
    const first: WallHitEvent = { ...hit(car, 3, 40), y: wallY };
    fx.update([car], [COAST], [first], 1 / 60);
    const afterHit = fx.particles.spawned;
    const marksAfterHit = stamps.length;
    glide(car, 0.5, 1 / 60, () => {
      fx.update([car], [COAST], [], 1 / 60);
    });
    const grinding = fx.particles.spawned - afterHit;
    expect(grinding).toBeGreaterThan(40);
    expect(stamps.length).toBeGreaterThan(marksAfterHit + 100);
    // one metre off the wall nothing more is added
    car.y -= 1;
    const before = fx.particles.spawned;
    glide(car, 0.5, 1 / 60, () => {
      fx.update([car], [COAST], [], 1 / 60);
    });
    expect(fx.particles.spawned).toBe(before);
  });

  it('smokes and marks the road in a slide, about as much at 30 as at 120 frames a second', () => {
    const run = (fps: number): { smoke: number; marks: number } => {
      const { fx, stamps } = effects();
      const car = carAt(35);
      car.slide = 1;
      car.sideSpeed = 9;
      fx.update([car], [COAST], [], 1 / fps);
      glide(car, 2, 1 / fps, () => {
        fx.update([car], [COAST], [], 1 / fps);
      });
      return { smoke: fx.particles.spawned, marks: stamps.length };
    };
    const slow = run(30);
    const fast = run(120);
    expect(slow.smoke).toBeGreaterThan(60);
    expect(Math.abs(slow.smoke - fast.smoke)).toBeLessThan(slow.smoke * 0.05);
    expect(slow.marks).toBeGreaterThan(2000);
    expect(Math.abs(slow.marks - fast.marks)).toBeLessThanOrEqual(8);
  });

  it('smokes off the line under full throttle and leaves marks from the rear tyres only', () => {
    const { fx, stamps } = effects();
    const car = carAt(0);
    const flat: CarInput = { steer: 0, throttle: 1, brake: 0 };
    for (let i = 0; i < 60; i++) {
      car.vx = car.forwardSpeed = Math.min(12, car.vx + 0.2);
      car.x += car.vx / 60;
      fx.update([car], [flat], [], 1 / 60);
    }
    expect(fx.particles.countOf(ParticleKind.Smoke)).toBeGreaterThan(5);
    expect(stamps.length).toBeGreaterThan(20);
    for (const s of stamps) expect(Math.abs(Math.abs(s.y) - 0.75)).toBeLessThan(1e-6);
  });

  it('throws sparks from under the car at a bump at top speed, never at moderate speed', () => {
    const sparksOver = (speed: number): number => {
      const { fx } = effects();
      const car = carAt(speed);
      // a kilometre of road has a few dozen stretches; some of them have a bump
      glide(car, 1000 / speed, 1 / 60, () => {
        car.lapDistance = car.x;
        fx.update([car], [{ steer: 0, throttle: 1, brake: 0 }], [], 1 / 60);
      });
      return fx.particles.spawned;
    };
    expect(sparksOver(55)).toBe(0);
    const fast = sparksOver(90);
    expect(fast).toBeGreaterThan(20);
    // rare and short: far from a constant stream
    expect(fast).toBeLessThan(600);
  });

  it('does the same thing every time for the same seed', () => {
    const play = (seed: number): Float64Array => {
      const { fx } = effects(seed);
      const car = carAt(40);
      car.slide = 1;
      car.sideSpeed = 7;
      let frame = 0;
      glide(car, 1.5, 1 / 60, () => {
        frame++;
        fx.update([car], [COAST], frame === 20 ? [hit(car, 15)] : [], 1 / 60);
      });
      const p = fx.particles;
      const out = new Float64Array(p.count * 4 + 1);
      out[0] = p.count;
      for (let i = 0; i < p.count; i++) {
        out[1 + i * 4] = p.x[i] ?? 0;
        out[2 + i * 4] = p.y[i] ?? 0;
        out[3 + i * 4] = p.z[i] ?? 0;
        out[4 + i * 4] = p.colour[i] ?? 0;
      }
      return out;
    };
    const a = play(11);
    expect(a[0]).toBeGreaterThan(20);
    expect(play(11)).toEqual(a);
    expect(play(12)).not.toEqual(a);
  });

  it('stays within its pool in the worst pile-up', () => {
    const { fx } = effects(3, 64);
    const car = carAt(40);
    car.slide = 1;
    car.sideSpeed = 9;
    glide(car, 1, 1 / 60, () => {
      fx.update([car], [COAST], [hit(car, 30), hit(car, 30)], 1 / 60);
      expect(fx.particles.count).toBeLessThanOrEqual(64);
    });
    expect(fx.particles.recycled).toBeGreaterThan(0);
    fx.clear();
    expect(fx.particles.count).toBe(0);
  });

  it('never changes the car or the events it is shown', () => {
    const { fx } = effects();
    const car = carAt(40);
    car.slide = 1;
    car.sideSpeed = 9;
    const event = hit(car, 12);
    const carBefore = JSON.stringify(car);
    const eventBefore = JSON.stringify(event);
    fx.update([car], [{ steer: 0.3, throttle: 1, brake: 1 }], [event], 1 / 60);
    expect(JSON.stringify(car)).toBe(carBefore);
    expect(JSON.stringify(event)).toBe(eventBefore);
  });

  it('does not draw a mark across the map when a car is put back on the track', () => {
    const { fx, stamps } = effects();
    const car = carAt(40);
    car.slide = 1;
    car.sideSpeed = 9;
    fx.update([car], [COAST], [], 1 / 60);
    car.x += 3;
    fx.teleported(0);
    fx.update([car], [COAST], [], 1 / 60);
    expect(stamps).toHaveLength(0);
  });
});

describe('CarEffects with the real simulation', () => {
  it('turns a crash on the Baku straight into a burst, a shake and marks', () => {
    const sim = new Simulation(bakuTrack, new WallCollider(new TrackWalls(bakuTrack).segments));
    const car = sim.addCar(FORMULA_SPEC, 1000);
    const heading = bakuTrack.headingAt(1000) + 0.35;
    car.heading = heading;
    car.vx = Math.cos(heading) * 55;
    car.vy = Math.sin(heading) * 55;
    const { fx, stamps } = effects();
    const inputs: CarInput[] = [COAST];
    let shake = 0;
    let worst = 0;
    let quietBefore = true;
    for (let frame = 0; frame < 60; frame++) {
      const events: SimEvent[] = [];
      for (let s = 0; s < SIM_HZ / 60; s++) events.push(...sim.step(inputs));
      if (worst === 0 && events.length === 0 && fx.particles.spawned > 0) quietBefore = false;
      for (const e of events) worst = Math.max(worst, e.impact);
      fx.update(sim.cars, inputs, events, 1 / 60);
      shake = Math.max(shake, fx.takeShake(car.id));
    }
    expect(worst).toBeGreaterThan(10);
    expect(quietBefore).toBe(true);
    expect(shake).toBeGreaterThan(0.5);
    expect(fx.particles.spawned).toBeGreaterThan(40);
    expect(fx.particles.countOf(ParticleKind.Chip)).toBeGreaterThan(5);
    expect(stamps.length).toBeGreaterThan(20);
  });
});
