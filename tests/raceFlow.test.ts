import { describe, expect, it } from 'vitest';
import { reachable } from '@/ai/PittingDriver';
import { SPRINT_POINTS } from '@/race/classification';
import { Neutralisation, type FlagOffence, type NeutralRunner } from '@/race/Neutralisation';
import {
  FORMATION_GIVE_BACK,
  FORMATION_PASS_PENALTY,
  RaceControl,
  type RaceEvent,
} from '@/race/RaceControl';
import { SafetyCar, SC_READY_S } from '@/race/SafetyCar';
import { pushOutOf } from '@/race/solidBody';
import { StartLights } from '@/race/StartLights';
import { COMPOUND_RULE_MIN_LAPS, compoundRuleApplies } from '@/race/TyreRule';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';

const DT = 1 / 120;
const L = bakuTrack.length;

describe('two-compound rule', () => {
  it('applies to a Grand Prix long enough for a stop, never to a sprint', () => {
    expect(compoundRuleApplies(51)).toBe(true);
    expect(compoundRuleApplies(COMPOUND_RULE_MIN_LAPS)).toBe(true);
    expect(compoundRuleApplies(COMPOUND_RULE_MIN_LAPS - 1)).toBe(false);
    expect(compoundRuleApplies(1)).toBe(false);
    expect(compoundRuleApplies(17, SPRINT_POINTS)).toBe(false);
  });
});

describe('the solid safety car', () => {
  it('pushes a car out of it and takes away the closing speed; the safety car does not move', () => {
    const sc = new Car(1000, { ...FORMULA_SPEC, length: 4.7, width: 1.95 });
    sc.x = 0;
    sc.y = 0;
    sc.heading = 0;
    sc.vx = 20;
    const car = new Car(1, FORMULA_SPEC);
    car.heading = 0;
    car.x = -4.5;
    car.y = 0;
    car.vx = 30;
    const impact = pushOutOf(car, sc);
    expect(impact).toBeCloseTo(10, 5);
    expect(car.vx).toBeLessThanOrEqual(20);
    expect(sc.x).toBe(0);
    expect(sc.vx).toBe(20);
    // out of reach now: no second touch
    expect(pushOutOf(car, sc)).toBe(0);
    const far = new Car(2, FORMULA_SPEC);
    far.x = -30;
    expect(pushOutOf(far, sc)).toBe(0);
  });
});

describe('safety car at the pit exit', () => {
  const lane = new PitLane(bakuTrack);
  it('stands lit at its spot, unmoved, until it is sent out; parks again', () => {
    const sc = new SafetyCar(bakuTrack, lane, () => 50);
    expect(sc.visible).toBe(false);
    sc.ready();
    expect(sc.visible).toBe(true);
    expect(sc.lights).toBe(true);
    expect(sc.waiting).toBe(true);
    const [x, y] = [sc.x, sc.y];
    for (let i = 0; i < 240; i++) sc.step(DT, 0.6);
    expect([sc.x, sc.y]).toEqual([x, y]);
    expect(sc.s).toBe(SC_READY_S);
    sc.deploy();
    expect(sc.waiting).toBe(false);
    for (let i = 0; i < 20 * 120 && sc.place !== 'track'; i++) sc.step(DT, 0.6);
    expect(sc.place).toBe('track');
    sc.park();
    expect(sc.visible).toBe(false);
  });

  it('a call-in while it waits sends it back to the garage', () => {
    const sc = new SafetyCar(bakuTrack, lane, () => 50);
    sc.ready();
    sc.callInThisLap();
    expect(sc.place).toBe('garage');
  });
});

describe('pit entry reach', () => {
  const lane = new PitLane(bakuTrack);
  it('lets a car in from before the lane and from its entry, not from beside it further on', () => {
    expect(reachable(lane, -100, 8)).toBe(true);
    expect(reachable(lane, 20, 2)).toBe(true);
    expect(reachable(lane, 20, 9)).toBe(false);
    // beside the lane at the grid or the exit: the wall is between
    expect(reachable(lane, lane.limitFrom + 10, 0)).toBe(false);
    expect(reachable(lane, lane.length - 20, 1)).toBe(false);
  });
});

/** Two cars side by side or passing under a forced VSC, flag rules followed every step. */
function vscPass(gap: (t: number) => number): FlagOffence[] {
  const flags = new Neutralisation(
    { track: bakuTrack, lane: null, pace: () => 60, forced: { type: 'vsc', at: 3000, time: 0 } },
    DT,
    L,
  );
  flags.setPosts(Array.from({ length: 20 }, (_, i) => i * 300));
  const cars = [new Car(0, FORMULA_SPEC), new Car(1, FORMULA_SPEC)];
  const offences: FlagOffence[] = [];
  let base = 1000;
  for (let tick = 1; tick <= 20 * 120; tick++) {
    const t = tick * DT;
    base += 30 * DT;
    // car 1 starts 20 m behind car 0; gap(t) is how far car 1 is ahead of car 0
    const p = [base, base + gap(t)];
    const runners: NeutralRunner[] = cars.map((car, i) => {
      const progress = p[i] ?? 0;
      car.lapDistance = bakuTrack.wrap(progress);
      car.trackOffset = i === 0 ? -2 : 2;
      car.vx = 30;
      return { car, progress, laps: Math.floor(progress / L), running: true };
    });
    const out = flags.step(
      runners,
      tick,
      { racing: true, finishing: false, raceTime: t, raceLaps: 10 },
      [],
    );
    offences.push(...out.offences);
  }
  return offences;
}

describe('passes under the VSC', () => {
  it('two cars abreast that swap noses by less than the margin pass nobody', () => {
    // from 20 m behind up alongside, then a nose ahead and back, again and again
    const offences = vscPass((t) => (t < 4 ? -20 + 5 * t : 0.6 * Math.sin(t * 3)));
    expect(offences).toEqual([]);
  });

  it('a clean pass kept is an offence', () => {
    const offences = vscPass((t) => Math.min(15, -20 + 5 * t));
    expect(offences.map((o) => o.carId)).toEqual([1]);
  });
});

/** Two cars on the formation lap: car 1 starts behind car 0; `ahead(t)` is how far car 1 is in front. */
function formationPass(ahead: (t: number) => number, slowLeader = false): RaceEvent[] {
  const cars = [new Car(0, FORMULA_SPEC), new Car(1, FORMULA_SPEC)];
  cars.forEach((car, i) => (car.lapDistance = L - 10 - 8 * i));
  const race = new RaceControl(
    {
      laps: 5,
      trackLength: L,
      lineAt: 0,
      dt: DT,
      lights: new StartLights(1, DT),
      formation: true,
    },
    cars,
  );
  const events: RaceEvent[] = [];
  let base = L - 10;
  for (let tick = 1; tick <= 40 * 120; tick++) {
    const t = tick * DT;
    const moving = !race.holding(tick - 1);
    if (moving) base += 25 * DT;
    const p = [base, base - 8 + (moving ? 8 + ahead(t) : 0)];
    cars.forEach((car, i) => {
      car.lapDistance = bakuTrack.wrap(p[i] ?? 0);
      car.vx = slowLeader && i === 0 ? 2 : 25;
    });
    events.push(...race.step(cars, tick));
  }
  return events.filter((e) => e.type === 'penalty');
}

describe('passes on the formation lap', () => {
  it('a place taken and kept costs the passer a penalty', () => {
    const pens = formationPass((t) => (t < 3 ? -8 : 10));
    expect(pens).toEqual([
      expect.objectContaining({
        carId: 1,
        seconds: FORMATION_PASS_PENALTY,
        reason: 'formationPass',
      }),
    ]);
  });

  it('a place given back in time costs nothing', () => {
    const back = 3 + FORMATION_GIVE_BACK / 2;
    expect(formationPass((t) => (t < 3 ? -8 : t < back ? 10 : -8))).toEqual([]);
  });

  it('passing a car that is crawling (delayed) is allowed', () => {
    expect(formationPass((t) => (t < 3 ? -8 : 10), true)).toEqual([]);
  });
});
