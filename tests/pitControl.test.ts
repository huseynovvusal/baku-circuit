import { describe, expect, it } from 'vitest';
import { PitControl, type PitEvent } from '@/race/PitControl';
import { EXIT_LINE_PENALTY, fixedStops, STOP_GO_SECONDS, STOP_SECONDS } from '@/race/PitTypes';
import type { RaceEvent } from '@/race/RaceControl';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { PIT_SPEED_LIMIT } from '@/sim/PitLimiter';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { BOX_LINE, FAST_LANE, PitLane, QUEUE_GAP } from '@/world/PitLane';

const lane = new PitLane(bakuTrack);

/**
 * PitControl with cars moved by hand along the lane (no physics): every step the test says where each car
 * is and how fast it goes, PitControl answers with events. A recording race stands in for RaceControl.
 */
class Rig {
  readonly cars: Car[];
  readonly control: PitControl;
  readonly events: PitEvent[] = [];
  readonly given: { carId: number; seconds: number }[] = [];
  readonly retired: number[] = [];
  laps = 0;
  tick = 0;
  /** time penalties race control gave since the last step (fed to PitControl as race events) */
  private raceEvents: RaceEvent[] = [];
  owed = new Map<number, number>();

  constructor(ids: readonly number[]) {
    this.cars = ids.map((id) => new Car(id, FORMULA_SPEC));
    this.control = new PitControl(
      {
        lane,
        dt: SIM_DT,
        race: {
          standingOf: () => ({ laps: this.laps }),
          addPenalty: (carId, seconds) => {
            this.given.push({ carId, seconds });
            this.owed.set(carId, (this.owed.get(carId) ?? 0) + seconds);
            this.raceEvents.push({
              type: 'penalty',
              carId,
              seconds,
              reason: 'pitSpeeding',
              tick: this.tick,
            });
          },
          servePenalty: (carId, seconds) => {
            const owed = this.owed.get(carId) ?? 0;
            const taken = Math.min(owed, seconds);
            this.owed.set(carId, owed - taken);
            return taken;
          },
          retire: (carId) => this.retired.push(carId),
        },
        strategy: fixedStops([1]),
      },
      this.cars,
    );
  }

  /** A time penalty from race control (track limits, a collision): served at the next stop. */
  penalty(carId: number, seconds: number): void {
    this.owed.set(carId, (this.owed.get(carId) ?? 0) + seconds);
    this.raceEvents.push({
      type: 'penalty',
      carId,
      seconds,
      reason: 'trackLimits',
      tick: this.tick,
    });
  }

  put(car: Car, s: number, lateral: number, speed: number): void {
    const [x, y] = lane.pointAt(s, lateral);
    const h = lane.headingAt(s);
    car.place(x, y, h);
    car.vx = Math.cos(h) * speed;
    car.vy = Math.sin(h) * speed;
    car.forwardSpeed = speed;
  }

  step(inputs: readonly CarInput[] = []): PitEvent[] {
    this.tick++;
    const raceEvents = this.raceEvents.splice(0);
    const out = this.control.step(this.cars, inputs, this.tick, raceEvents);
    this.events.push(...out);
    return out;
  }

  /**
   * Drive car 0 down the whole lane at `kmh` (the limit zone at `zoneKmh`), into the box and through the stop
   * when it stops, out to the end (past the last speed line `exitLateral` metres right of the lane centre).
   * Returns the ticks it stood in the box.
   */
  driveThrough(kmh: number, zoneKmh: number, pit: boolean, exitLateral = 0): number {
    const car = this.cars[0];
    if (!car) throw new Error('no car');
    const input: CarInput = { steer: 0, throttle: 0, brake: 0, pit };
    let s = -20;
    let held = 0;
    let released = false;
    const box = lane.boxOf(car.id).s;
    while (s < lane.length + 10) {
      const zone = lane.inLimitZone(s);
      const v = (zone ? zoneKmh : kmh) / 3.6;
      const target = this.control.stopTarget(car.id);
      const phase = this.control.phaseOf(car.id);
      if (!released && (phase === 'box' || (target !== null && s >= target))) {
        // in the box: standing still until released
        this.put(car, target ?? box, BOX_LINE, 0);
        this.step([input]);
        held++;
        released = this.control.phaseOf(car.id) === 'lane';
        continue;
      }
      const lateral =
        target !== null && target - s < 20 ? BOX_LINE : s > lane.limitTo ? exitLateral : FAST_LANE;
      this.put(car, s, lateral, v);
      this.step([input]);
      s += v * SIM_DT;
    }
    return held;
  }
}

const types = (events: readonly PitEvent[]): string[] => events.map((e) => e.type);

describe('pit lane rules (PitControl)', () => {
  it('a stop holds the car 2.4 s and fits the strategy compound', () => {
    const r = new Rig([0]);
    const held = r.driveThrough(70, 78, true);
    expect(types(r.events)).toEqual(['pitEntry', 'pitStop', 'pitRelease', 'pitExit']);
    const stop = r.events.find((e) => e.type === 'pitStop');
    expect(stop?.type === 'pitStop' && stop.compound).toBe('hard');
    expect(held * SIM_DT).toBeCloseTo(STOP_SECONDS, 1);
    expect(r.given).toEqual([]);
  });

  it('speeding between the lines gives one 5 s penalty, served at the next stop', () => {
    const r = new Rig([0]);
    r.driveThrough(70, 90, false);
    expect(types(r.events)).toEqual(['pitEntry', 'pitSpeeding', 'pitExit']);
    expect(r.given).toEqual([{ carId: 0, seconds: 5 }]);
    expect(r.control.owedSeconds(0)).toBe(5);
    // the next visit: 5 s standing first, then the work
    const held = r.driveThrough(70, 78, true);
    const stop = r.events.find((e) => e.type === 'pitStop');
    expect(stop?.type === 'pitStop' ? [stop.served, stop.seconds] : null).toEqual([
      5,
      5 + STOP_SECONDS,
    ]);
    expect(held * SIM_DT).toBeCloseTo(5 + STOP_SECONDS, 1);
    expect(r.events.some((e) => e.type === 'penaltyServed' && e.kind === 'time')).toBe(true);
    expect(r.owed.get(0)).toBe(0);
  });

  it('crossing the pit exit line on the way out gives one 5 s penalty', () => {
    const r = new Rig([0]);
    // the exit line runs on from the last speed line along the strip's track-side edge
    expect(lane.exitLineTo).toBeGreaterThan(lane.limitTo + 40);
    expect(lane.exitLineTo).toBeLessThan(lane.length);
    r.driveThrough(70, 78, false, lane.lineLateralAt(lane.exitLineTo - 20) + 0.4);
    expect(types(r.events)).toEqual(['pitEntry', 'pitExitLine', 'pitExit']);
    expect(r.given).toEqual([{ carId: 0, seconds: EXIT_LINE_PENALTY }]);
    // on the pit side of the line: nothing
    const clean = new Rig([0]);
    clean.driveThrough(70, 78, false);
    expect(clean.given).toEqual([]);
  });

  it('a time penalty from race control is served at the stop', () => {
    const r = new Rig([0]);
    r.penalty(0, 10);
    r.step();
    expect(r.control.owedSeconds(0)).toBe(10);
    const held = r.driveThrough(70, 78, true);
    expect(held * SIM_DT).toBeCloseTo(10 + STOP_SECONDS, 1);
  });

  it('a drive-through is served by driving the lane without stopping', () => {
    const r = new Rig([0]);
    r.control.addPenalty(0, 'driveThrough');
    r.step();
    expect(r.control.pendingPenalties(0)).toEqual(['driveThrough']);
    // no stop needed (and none asked)
    expect(r.control.stopTarget(0)).toBeNull();
    r.driveThrough(70, 78, false);
    expect(types(r.events)).toEqual(['pitPenalty', 'pitEntry', 'penaltyServed', 'pitExit']);
    expect(r.control.pendingPenalties(0)).toEqual([]);
  });

  it('a stop-go holds the car 10 s with no work', () => {
    const r = new Rig([0]);
    r.control.addPenalty(0, 'stopGo');
    r.step();
    // the car must stop even without asking
    expect(r.control.stopTarget(0)).toBe(lane.boxOf(0).s);
    const held = r.driveThrough(70, 78, false);
    const stop = r.events.find((e) => e.type === 'pitStop');
    expect(stop?.type === 'pitStop' ? [stop.seconds, stop.compound] : null).toEqual([
      STOP_GO_SECONDS,
      null,
    ]);
    expect(held * SIM_DT).toBeCloseTo(STOP_GO_SECONDS, 1);
    expect(r.control.pendingPenalties(0)).toEqual([]);
  });

  it('an unserved penalty brings the black flag after three laps', () => {
    const r = new Rig([0]);
    r.control.addPenalty(0, 'driveThrough');
    r.step();
    r.laps = 2;
    r.step();
    expect(r.retired).toEqual([]);
    r.laps = 3;
    r.step();
    expect(r.retired).toEqual([0]);
    expect(types(r.events)).toContain('blackFlag');
  });

  it('team-mates double-stack: the second waits behind the box', () => {
    const r = new Rig([0, 10]);
    const [a, b] = r.cars;
    if (!a || !b) throw new Error('two cars');
    const box = lane.boxOf(0).s;
    const pit: CarInput = { steer: 0, throttle: 0, brake: 0, pit: true };
    // both enter the lane
    r.put(a, 330, FAST_LANE, 20);
    r.put(b, 310, FAST_LANE, 20);
    r.step([pit, pit]);
    expect(r.control.phaseOf(0)).toBe('lane');
    expect(r.control.phaseOf(10)).toBe('lane');
    // the first stands in the box
    r.put(a, box, BOX_LINE, 0);
    r.step([pit, pit]);
    expect(r.control.phaseOf(0)).toBe('box');
    expect(r.control.stopTarget(10)).toBe(box - QUEUE_GAP);
    // the second cannot take the box while it is taken
    r.put(b, box, BOX_LINE + 0.5, 0);
    r.step([pit, pit]);
    expect(r.control.phaseOf(10)).toBe('lane');
  });

  it('holds the release while a car comes down the fast lane right behind', () => {
    const r = new Rig([0, 1]);
    const [a, b] = r.cars;
    if (!a || !b) throw new Error('two cars');
    const box = lane.boxOf(0).s;
    const pit: CarInput = { steer: 0, throttle: 0, brake: 0, pit: true };
    r.put(a, 330, FAST_LANE, 20);
    r.put(b, 300, FAST_LANE, 20);
    r.step([pit, { steer: 0, throttle: 0, brake: 0 }]);
    r.put(a, box, BOX_LINE, 0);
    r.step([pit]);
    expect(r.control.phaseOf(0)).toBe('box');
    const ticks = Math.round(STOP_SECONDS / SIM_DT);
    for (let i = 0; i < ticks; i++) {
      // the other car stays 10 m behind the box, moving
      r.put(b, box - 10, FAST_LANE, 20);
      r.put(a, box, BOX_LINE, 0);
      r.step([pit]);
    }
    expect(r.control.phaseOf(0)).toBe('box');
    // it passes: the box car goes (the step after: positions are read in car order)
    for (let i = 0; i < 2; i++) {
      r.put(b, box + 30 + i, FAST_LANE, 20);
      r.put(a, box, BOX_LINE, 0);
      r.step([pit]);
    }
    expect(r.control.phaseOf(0)).toBe('lane');
  });
});

describe('forced release', () => {
  /** Car 0 done in its box and kept there past the longest wait by car 1 standing in the fast lane behind. */
  function waited(): { r: Rig; a: Car; b: Car; box: number; pit: CarInput } {
    const r = new Rig([0, 1]);
    const [a, b] = r.cars;
    if (!a || !b) throw new Error('two cars');
    const box = lane.boxOf(0).s;
    const pit: CarInput = { steer: 0, throttle: 0, brake: 0, pit: true };
    r.put(a, 330, FAST_LANE, 20);
    r.put(b, 300, FAST_LANE, 20);
    r.step([pit, { steer: 0, throttle: 0, brake: 0 }]);
    for (let i = 0; i < Math.round((STOP_SECONDS + 7) / SIM_DT); i++) {
      r.put(a, box, BOX_LINE, 0);
      r.put(b, box - 10, FAST_LANE, 1);
      r.step([pit]);
    }
    expect(r.control.phaseOf(0)).toBe('box');
    return { r, a, b, box, pit };
  }

  it('after the longest wait still keeps a car coming at the lane speed off the merging one', () => {
    const { r, a, b, box, pit } = waited();
    // 24 m behind at 78 km/h: about a second away, the released car needs two to pull out
    for (let i = 0; i < 3; i++) {
      r.put(a, box, BOX_LINE, 0);
      r.put(b, box - 24, FAST_LANE, 21.6);
      r.step([pit]);
    }
    expect(r.control.phaseOf(0)).toBe('box');
  });

  it('after the longest wait releases ahead of a slow train 24 m behind', () => {
    const { r, a, b, box, pit } = waited();
    for (let i = 0; i < 3; i++) {
      r.put(a, box, BOX_LINE, 0);
      r.put(b, box - 24, FAST_LANE, 4);
      r.step([pit]);
    }
    expect(r.control.phaseOf(0)).toBe('lane');
  });
});

describe('pit limiter', () => {
  it('holds a car at full throttle to the 80 km/h limit', () => {
    const sim = new Simulation(bakuTrack, new WallCollider([]));
    const car = sim.addCar(FORMULA_SPEC, 5700, 0);
    let top = 0;
    for (let t = 0; t < 6 / SIM_DT; t++) {
      sim.step([{ steer: 0, throttle: 1, brake: 0, limiter: true }]);
      top = Math.max(top, car.forwardSpeed);
    }
    expect(top * 3.6).toBeLessThanOrEqual(PIT_SPEED_LIMIT * 3.6 + 0.5);
    expect(car.forwardSpeed * 3.6).toBeGreaterThan(PIT_SPEED_LIMIT * 3.6 - 3);
  });
});
