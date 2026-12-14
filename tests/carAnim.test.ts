import { describe, expect, it } from 'vitest';
import { CarEffects } from '@/fx/CarEffects';
import { puffAlpha } from '@/fx/ParticlePainter';
import { ParticleKind } from '@/fx/ParticleKind';
import { FRONT_TYRE_W } from '@/models/car/frame';
import { LIVERIES } from '@/models/car/liveries';
import { assembleCar, compoundOf } from '@/models/car/rig';
import { buildFlap, buildWheel, WHEEL_BLUR, WHEEL_PHASES } from '@/models/car/running';
import { buildFormulaCar } from '@/models/formulaCar';
import { CarAnim, steerAngle } from '@/render/car/CarAnim';
import { stackPoint } from '@/render/LiveStack';
import { easeFade } from '@/render/PropLayer';
import { overlapsCore, Scene, type SceneItem, type ScreenBox } from '@/render/Scene';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import type { CarInput } from '@/sim/types';
import { aidsFor } from '@/sim/DriverAids';
import { Simulation } from '@/sim/Simulation';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { overtakeLines } from '@/world/overtakeLines';
import { VoxKind, type Vox } from '@/voxel/Vox';

const DT = 1 / 120;

function carAt(speed: number): Car {
  const car = new Car(0, FORMULA_SPEC);
  car.vx = car.forwardSpeed = speed;
  return car;
}

function run(anim: CarAnim, car: Car, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) anim.step(car, DT);
}

describe('CarAnim', () => {
  it('heats the brakes under a hard stop and lets them cool', () => {
    const anim = new CarAnim();
    const car = carAt(70);
    car.brake = 1;
    car.brakeBite = 1;
    run(anim, car, 0.6);
    expect(anim.frontHeat).toBeGreaterThan(0.5);
    expect(anim.rearHeat).toBeLessThan(anim.frontHeat);
    expect(anim.brakeLight).toBe(1);
    const hot = anim.frontHeat;
    car.brake = 0;
    run(anim, car, 0.2);
    expect(anim.brakeLight).toBe(0);
    run(anim, car, 3);
    expect(anim.frontHeat).toBeLessThan(hot * 0.3);
  });

  it('draws the rear wing flap as Straight Mode opens it', () => {
    const anim = new CarAnim();
    const car = carAt(75);
    car.throttle = 1;
    run(anim, car, 1);
    // flat out but outside a Straight Mode zone: the flap stays shut
    expect(anim.flapOpen).toBe(false);
    car.aids.flaps.flap = 0.3;
    run(anim, car, DT);
    expect(anim.flapOpen).toBe(false);
    car.aids.flaps.flap = 1;
    run(anim, car, DT);
    expect(anim.flapOpen).toBe(true);
    car.aids.flaps.flap = 0.2;
    run(anim, car, DT);
    expect(anim.flapOpen).toBe(false);
  });

  it('opens the flap on a Straight Mode straight in the simulation, and shuts it on the brakes', () => {
    const sim = new Simulation(bakuTrack, new WallCollider([]));
    sim.aids = aidsFor(bakuTrack, overtakeLines(bakuTrack), false);
    const zone = sim.aids.zones[0];
    if (!zone) throw new Error('no Straight Mode zone');
    const car = sim.addCar(FORMULA_SPEC, zone.from + 20, 0);
    car.vx = Math.cos(car.heading) * 70;
    car.vy = Math.sin(car.heading) * 70;
    car.forwardSpeed = 70;
    const anim = new CarAnim();
    const go: CarInput = { steer: 0, throttle: 1, brake: 0 };
    for (let i = 0; i < 60; i++) {
      sim.step([go]);
      anim.step(car, DT);
    }
    expect(anim.flapOpen).toBe(true);
    for (let i = 0; i < 60; i++) {
      sim.step([{ steer: 0, throttle: 0, brake: 1 }]);
      anim.step(car, DT);
    }
    expect(anim.flapOpen).toBe(false);
  });

  it('turns the wheels slowly at low speed, caps the pattern rate and blurs when fast', () => {
    const anim = new CarAnim();
    const car = carAt(3);
    run(anim, car, 0.25);
    expect(anim.frontPattern()).toBeGreaterThan(0);
    expect(anim.frontPattern()).toBeLessThan(WHEEL_PHASES);
    // never more than the cap per second, however fast
    const fast = new CarAnim();
    const quick = carAt(22);
    const before = fast.frontTurn;
    run(fast, quick, 0.5);
    expect(fast.frontTurn - before).toBeLessThanOrEqual(9 + 1e-6);
    run(fast, carAt(60), DT);
    expect(fast.frontPattern()).toBe(WHEEL_BLUR);
    expect(fast.rearPattern()).toBe(WHEEL_BLUR);
  });

  it('stops a locked front wheel', () => {
    const anim = new CarAnim();
    const car = carAt(20);
    car.brake = 1;
    car.brakeBite = 1;
    anim.step(car, DT);
    const at = anim.frontTurn;
    run(anim, car, 0.3);
    expect(anim.frontTurn).toBe(at);
    expect(anim.frontPattern()).not.toBe(WHEEL_BLUR);
  });

  it('draws steering in whole steps and changes its key when the look changes', () => {
    expect(steerAngle(0)).toBe(0);
    expect(steerAngle(1)).toBeCloseTo(0.36, 6);
    expect(steerAngle(-2)).toBeCloseTo(-0.36, 6);
    expect(steerAngle(0.01)).toBe(steerAngle(0.02));
    const anim = new CarAnim();
    expect(anim.key(steerAngle(0.5))).not.toBe(anim.key(steerAngle(0)));
    const k = anim.key(0);
    run(anim, carAt(3), 0.3);
    expect(anim.key(0)).not.toBe(k);
  });

  it('is deterministic', () => {
    const a = new CarAnim();
    const b = new CarAnim();
    const car = carAt(50);
    car.throttle = 0.7;
    run(a, car, 1);
    run(b, car, 1);
    expect(a).toEqual(b);
  });
});

describe('car rig', () => {
  it.each(LIVERIES.slice(0, 3).map((l, i) => [i, l] as const))(
    'puts back together into the whole car (livery %i)',
    (_, l) => {
      const whole = buildFormulaCar(l);
      const rebuilt = assembleCar(l, null, false);
      let filledWhole = 0;
      let differ = 0;
      for (let z = 0; z < whole.sz; z++)
        for (let y = 0; y < whole.sy; y++)
          for (let x = 0; x < whole.sx; x++) {
            const a = whole.kindAt(x, y, z) !== VoxKind.Empty;
            const b = rebuilt.kindAt(x, y, z) !== VoxKind.Empty;
            if (a) filledWhole++;
            if (a !== b) differ++;
          }
      expect(filledWhole).toBeGreaterThan(5000);
      expect(differ).toBe(0);
    },
  );

  it('marks each wheel phase differently and the blur plainly', () => {
    const c = compoundOf(LIVERIES[0] ?? ({ number: 1 } as never));
    const looks = new Set<string>();
    for (let p = 0; p <= WHEEL_BLUR; p++)
      looks.add(Array.from(buildWheel(FRONT_TYRE_W, -1, c, p).colour).join(','));
    expect(looks.size).toBe(WHEEL_BLUR + 1);
  });

  it('opens the flap flat', () => {
    const l = LIVERIES[0];
    if (!l) throw new Error('no livery');
    const shut = buildFlap(l, false);
    const open = buildFlap(l, true);
    const top = (v: Vox, z: number): number => {
      let n = 0;
      for (let y = 0; y < v.sy; y++)
        for (let x = 0; x < v.sx; x++) if (v.kindAt(x, y, z) !== VoxKind.Empty) n++;
      return n;
    };
    expect(top(shut, 0)).toBeGreaterThan(0);
    expect(top(open, 0)).toBe(0);
  });
});

describe('stackPoint', () => {
  it('rotates, squashes and lifts each slice', () => {
    const p = stackPoint(0, 10, 0, 0, 0, 0, { x: 0, y: 0 });
    expect(p).toEqual({ x: 10, y: 0 });
    const q = stackPoint(Math.PI / 2, 10, 0, 5, 0, 0, { x: 0, y: 0 });
    expect(q.x).toBeCloseTo(0, 6);
    expect(q.y).toBeCloseTo(10 * 0.72 - 5, 6);
    // a lean moves higher slices further
    const r = stackPoint(0, 0, 0, 10, 0.2, 0.1, { x: 0, y: 0 });
    expect(r.x).toBeCloseTo(1, 6);
    expect(r.y).toBeCloseTo(2 * 0.72 - 10, 6);
  });
});

describe('fading props in front of cars', () => {
  const box = (x0: number, y0: number, x1: number, y1: number): ScreenBox => ({ x0, y0, x1, y1 });
  const item = (b: ScreenBox, extra: Partial<SceneItem>): SceneItem => ({
    depth: 0,
    draw: () => undefined,
    box: b,
    ...extra,
  });

  it('fades a tall prop over the middle of a car instead of covering it', () => {
    const car = item(box(0, 0, 40, 20), { covered: false });
    const fence = item(box(10, 5, 30, 15), { fade: false });
    Scene.markCovered([car, fence]);
    expect(fence.fade).toBe(true);
    expect(car.covered).toBe(false);
  });

  it('leaves a prop that only touches the corner of a car alone', () => {
    const car = item(box(0, 0, 40, 20), { covered: false });
    const tree = item(box(38, 18, 60, 40), { fade: false });
    Scene.markCovered([car, tree]);
    expect(tree.fade).toBe(false);
    expect(overlapsCore(box(0, 0, 40, 20), box(38, 18, 60, 40))).toBe(false);
  });

  it('still covers a car with a solid item', () => {
    const car = item(box(0, 0, 40, 20), { covered: false });
    const building = item(box(10, 5, 30, 15), {});
    Scene.markCovered([car, building]);
    expect(car.covered).toBe(true);
  });

  it('eases the opacity over a short time', () => {
    let a = 1;
    a = easeFade(a, 0.4, 0.05);
    expect(a).toBeLessThan(1);
    expect(a).toBeGreaterThan(0.4);
    a = easeFade(a, 0.4, 1);
    expect(a).toBe(0.4);
    expect(easeFade(0.4, 1, 1)).toBe(1);
  });
});

describe('exhaust and brake effects', () => {
  const effects = (): CarEffects =>
    new CarEffects({ seed: 3, capacity: 2048, stamp: () => undefined });
  const count = (fx: CarEffects, kind: ParticleKind): number => {
    let n = 0;
    for (let i = 0; i < fx.particles.count; i++) if (fx.particles.kind[i] === kind) n++;
    return n;
  };
  function drive(fx: CarEffects, car: Car, input: CarInput, seconds: number): number {
    let flames = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      car.throttle = input.throttle;
      car.brake = input.brake;
      car.x += car.vx * DT;
      fx.update([car], [input], [], DT);
      flames = Math.max(flames, count(fx, ParticleKind.Flame));
    }
    return flames;
  }

  it('pops flames on a lift at speed, never at steady throttle', () => {
    const steady = effects();
    const car = carAt(60);
    car.brakeBite = 1;
    expect(drive(steady, car, { steer: 0, throttle: 1, brake: 0 }, 2)).toBe(0);
    let popped = 0;
    for (let seed = 0; seed < 6; seed++) {
      const fx = new CarEffects({ seed, capacity: 2048, stamp: () => undefined });
      const c = carAt(60);
      drive(fx, c, { steer: 0, throttle: 1, brake: 0 }, 0.2);
      if (drive(fx, c, { steer: 0, throttle: 0, brake: 0 }, 0.4) > 0) popped++;
    }
    expect(popped).toBeGreaterThan(0);
  });

  it('throws brake dust only on a very hard stop', () => {
    const soft = effects();
    const a = carAt(60);
    a.brakeBite = 1;
    drive(soft, a, { steer: 0, throttle: 0, brake: 0.5 }, 0.3);
    const softSmoke = count(soft, ParticleKind.Smoke);
    const hard = effects();
    const b = carAt(60);
    b.brakeBite = 1;
    drive(hard, b, { steer: 0, throttle: 0, brake: 1 }, 0.3);
    expect(count(hard, ParticleKind.Smoke)).toBeGreaterThan(softSmoke + 4);
  });

  it('fades smoke in and out smoothly', () => {
    expect(puffAlpha(1)).toBe(0);
    expect(puffAlpha(0)).toBe(0);
    expect(puffAlpha(0.95)).toBeGreaterThan(0.3);
    let last = puffAlpha(0.9);
    for (let t = 0.85; t > 0; t -= 0.05) {
      const a = puffAlpha(t);
      expect(a).toBeLessThanOrEqual(last + 1e-9);
      expect(last - a).toBeLessThan(0.1);
      last = a;
    }
  });
});
