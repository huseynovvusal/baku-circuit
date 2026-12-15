import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { CompoundRule, keepsCompoundRule } from '@/race/TyreRule';
import { compoundParam, tyreSettings } from '@/race/TyreSetup';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import {
  BLANKET_TEMP,
  CLIFF,
  COMPOUND_SPECS,
  compoundsUsed,
  cornerGrip,
  cornerLoads,
  fitTyres,
  stepTyres,
  tempGrip,
  TRACK_TEMP,
  TyreState,
  TYRES_ON,
  tyreAge,
  wearGrip,
  worstWear,
  type Compound,
  type TyreLoad,
} from '@/sim/Tyres';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';
import { tempBand, lifeLeft } from '@/ui/TyrePanel';

/** A hard right-hand bend at speed. */
const CORNER: TyreLoad = { speed: 50, lateral: 25, longitudinal: 0, slide: 0 };
const CRUISE: TyreLoad = { speed: 80, lateral: 0, longitudinal: 0, slide: 0 };

function set(c: Compound, temp = 95): TyreState {
  const t = new TyreState();
  fitTyres(t, c, { temp });
  return t;
}

/** Run a load for a number of seconds. */
function run(t: TyreState, load: TyreLoad, seconds: number, wearScale = 1): void {
  const s = { ...TYRES_ON, wearScale };
  for (let i = 0; i < seconds / SIM_DT; i++) stepTyres(t, load, s, SIM_DT);
}

describe('grip curve', () => {
  it('fades slowly with wear, then falls off the cliff', () => {
    expect(wearGrip(0)).toBe(1);
    const before = wearGrip(CLIFF) - wearGrip(CLIFF - 0.25);
    const after = wearGrip(1) - wearGrip(CLIFF);
    expect(before).toBeLessThan(0);
    expect(after).toBeLessThan(before * 5);
    expect(wearGrip(1)).toBeLessThan(0.75);
    for (let w = 0; w < 1; w += 0.05) expect(wearGrip(w + 0.05)).toBeLessThan(wearGrip(w));
  });

  it('is full inside the window and lower when cold or overheated', () => {
    const m = COMPOUND_SPECS.medium;
    expect(tempGrip(m, (m.windowLow + m.windowHigh) / 2)).toBe(1);
    expect(tempGrip(m, BLANKET_TEMP)).toBeLessThan(0.97);
    expect(tempGrip(m, m.windowHigh + 20)).toBeLessThan(1);
    expect(tempGrip(m, 0)).toBeGreaterThanOrEqual(0.82);
  });

  it('orders the compounds soft > medium > hard when new and warm', () => {
    const s = cornerGrip('soft', 0, 100);
    const m = cornerGrip('medium', 0, 100);
    const h = cornerGrip('hard', 0, 100);
    expect(s).toBeGreaterThan(m);
    expect(m).toBeGreaterThan(h);
    // a worn soft is slower than a new hard
    expect(cornerGrip('soft', 0.9, 100)).toBeLessThan(h);
  });
});

describe('wear and temperature', () => {
  it('loads the outside tyres in a bend, the fronts under braking, the rears under power', () => {
    const right = cornerLoads(CORNER);
    expect(right[0]).toBeGreaterThan(right[1] ?? 0); // left side outside in a right-hander
    const left = cornerLoads({ ...CORNER, lateral: -25 });
    expect(left[1]).toBeGreaterThan(left[0] ?? 0);
    const brake = cornerLoads({ speed: 60, lateral: 0, longitudinal: -30, slide: 0 });
    expect(brake[0]).toBeGreaterThan(brake[2] ?? 0);
    const power = cornerLoads({ speed: 20, lateral: 0, longitudinal: 10, slide: 0 });
    expect(power[2]).toBeGreaterThan(power[0] ?? 0);
  });

  it('wears with corner load: soft fastest, hard slowest, nothing on a straight', () => {
    const wear = (c: Compound): number => {
      const t = set(c);
      run(t, CORNER, 20);
      return worstWear(t);
    };
    expect(wear('soft')).toBeGreaterThan(wear('medium'));
    expect(wear('medium')).toBeGreaterThan(wear('hard'));
    const t = set('medium');
    run(t, CRUISE, 20);
    expect(worstWear(t)).toBe(0);
  });

  it('wears faster when sliding and when overheated', () => {
    const calm = set('medium');
    run(calm, CORNER, 10);
    const slide = set('medium');
    run(slide, { ...CORNER, slide: 0.8 }, 10);
    expect(worstWear(slide)).toBeGreaterThan(worstWear(calm) * 1.5);
    const hot = set('medium', 140);
    const warm = set('medium', 100);
    run(hot, CORNER, 1);
    run(warm, CORNER, 1);
    expect(worstWear(hot)).toBeGreaterThan(worstWear(warm));
  });

  it('warms from the blankets with work and cools towards the track on a straight', () => {
    const t = set('medium', BLANKET_TEMP);
    run(t, CORNER, 30);
    expect(Math.max(...t.temp)).toBeGreaterThan(95);
    const hot = Math.max(...t.temp);
    run(t, CRUISE, 30);
    expect(Math.max(...t.temp)).toBeLessThan(hot);
    expect(Math.min(...t.temp)).toBeGreaterThan(TRACK_TEMP);
    // a soft warms quicker than a hard
    const s = set('soft', BLANKET_TEMP);
    const h = set('hard', BLANKET_TEMP);
    run(s, CORNER, 5);
    run(h, CORNER, 5);
    expect(Math.max(...s.temp)).toBeGreaterThan(Math.max(...h.temp));
  });

  it('scales wear: 0 keeps the set new, 2 wears twice as fast', () => {
    const one = set('medium');
    const two = set('medium');
    const none = set('medium');
    run(one, CORNER, 10, 1);
    run(two, CORNER, 10, 2);
    run(none, CORNER, 10, 0);
    expect(worstWear(two)).toBeCloseTo(2 * worstWear(one), 6);
    expect(worstWear(none)).toBe(0);
  });

  it('counts sets, compounds and age', () => {
    const t = new TyreState();
    fitTyres(t, 'medium');
    expect(compoundsUsed(t)).toBe(1);
    expect(keepsCompoundRule(t)).toBe(false);
    expect(keepsCompoundRule(t, true)).toBe(true);
    t.distance = 6000 * 3.5;
    expect(tyreAge(t, 6000)).toBe(3);
    fitTyres(t, 'medium');
    expect(compoundsUsed(t)).toBe(1);
    fitTyres(t, 'hard', { age: 2 });
    expect(compoundsUsed(t)).toBe(2);
    expect(t.sets).toBe(3);
    expect(tyreAge(t, 6000)).toBe(2);
    expect(keepsCompoundRule(t)).toBe(true);
  });
});

describe('tyres in the simulation', () => {
  /** A few cars of the race AI on a mix of compounds; returns every number of the end state. */
  function race(seconds: number, tyres = TYRES_ON): { state: number[]; grips: number[] } {
    const walls = new WallCollider(new TrackWalls(bakuTrack).segments);
    const sim = new Simulation(bakuTrack, walls, tyres);
    const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
    const compounds: Compound[] = ['soft', 'medium', 'hard'];
    const drivers = compounds.map((c, i) => {
      const car = sim.addCar(FORMULA_SPEC, 300 - i * 16, i % 2 ? 2 : -2);
      fitTyres(car.tyres, c);
      return new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.97, line: 0 }, SIM_DT);
    });
    const grips: number[] = [];
    for (let i = 0; i < seconds / SIM_DT; i++) {
      sim.step(
        sim.cars.map((car, k) => drivers[k]?.control(car) ?? { steer: 0, throttle: 0, brake: 0 }),
      );
      if (i % 120 === 0) grips.push(...sim.cars.map((c) => c.tyres.grip));
    }
    return {
      state: sim.cars.flatMap((c) => [c.x, c.y, c.heading, ...c.tyres.wear, ...c.tyres.temp]),
      grips,
    };
  }

  it('is deterministic: the same race gives the same wear and temperatures', () => {
    const a = race(20);
    const b = race(20);
    expect(a.state).toEqual(b.state);
  });

  it('changes the grip the physics gets only when switched on', () => {
    const on = race(10);
    expect(on.grips.some((g) => g !== 1)).toBe(true);
    const off = race(10, { ...TYRES_ON, enabled: false });
    // switched off, nothing steps the tyres: every car keeps the grip its set was fitted with
    expect(off.grips.every((g, i) => g === off.grips[i % 3])).toBe(true);
    expect(off.state.slice(3, 7)).toEqual([0, 0, 0, 0]);
  });
});

describe('rules and settings', () => {
  it('wears at the real rate per lap whatever the race length, times the wear option', () => {
    // a 1-lap race used to wear 51 times faster (scaled to the full distance) and ended on 0-40 % tyres
    expect(tyreSettings().wearScale).toBe(1);
    expect(tyreSettings(2).wearScale).toBe(2);
    expect(tyreSettings(0).wearScale).toBe(0);
    expect(tyreSettings(-1).wearScale).toBe(0);
    expect(compoundParam('S')).toBe('soft');
    expect(compoundParam('hard')).toBe('hard');
    expect(compoundParam('x')).toBeNull();
  });

  it('penalises one-compound cars at the chequered flag, once', () => {
    const one = { id: 0, tyres: set('medium') };
    const two = { id: 1, tyres: set('medium') };
    fitTyres(two.tyres, 'hard');
    const given: [number, number][] = [];
    const desk = { addPenalty: (id: number, s: number) => given.push([id, s]) };
    const rule = new CompoundRule(true);
    expect(rule.observe([], [one, two], desk)).toEqual([]);
    const flag = [{ type: 'chequered', carId: 1, tick: 9 } as const];
    expect(rule.observe(flag, [two, one], desk)).toEqual([0]);
    expect(rule.observe(flag, [two, one], desk)).toEqual([]);
    expect(given).toEqual([[0, 30]]);
    expect(new CompoundRule(false).observe(flag, [one], desk)).toEqual([]);
  });
});

describe('tyre graphic helpers', () => {
  it('bands temperatures against the window and shows life left', () => {
    expect(tempBand('medium', 60)).toBe('cold');
    expect(tempBand('medium', 80)).toBe('cool');
    expect(tempBand('medium', 100)).toBe('ok');
    expect(tempBand('medium', 115)).toBe('warm');
    expect(tempBand('medium', 140)).toBe('hot');
    expect(lifeLeft(0.256)).toBe(74);
    expect(lifeLeft(1.2)).toBe(0);
  });
});
