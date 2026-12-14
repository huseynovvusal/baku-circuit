import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { RaceControl } from '@/race/RaceControl';
import { ByteReader, ByteWriter } from '@/race/replay/bytes';
import { InputDecoder, InputEncoder, INPUT_SCALE } from '@/race/replay/inputCodec';
import { packReplay, stateHash, toJson, unpackReplay } from '@/race/replay/Replay';
import { ReplayPlayer, ReplayRecorder, type InputTap } from '@/race/replay/ReplayTap';
import { RewindBuffer, StateSnapshot } from '@/race/replay/Rewind';
import { lapJumpTarget } from '@/ui/ReplayViewer';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { NO_INPUT, type CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

describe('byte stream', () => {
  it('round-trips varints, zigzags and strings', () => {
    const w = new ByteWriter();
    const values = [0, 1, 127, 128, 300, 2 ** 31, 2 ** 40 + 3];
    const signed = [0, -1, 1, -64, 63, -1000000, 123456789];
    for (const v of values) w.varint(v);
    for (const v of signed) w.zigzag(v);
    w.string('ŞİRVAN ə');
    const r = new ByteReader(w.bytes());
    expect(values.map(() => r.varint())).toEqual(values);
    expect(signed.map(() => r.zigzag())).toEqual(signed);
    expect(r.string()).toBe('ŞİRVAN ə');
    expect(r.done).toBe(true);
  });
});

describe('input codec', () => {
  it('round-trips quantised inputs, keys added on the way, unknown value types dropped', () => {
    const enc = new InputEncoder(2);
    const ticks: (CarInput | undefined)[][] = [
      [{ steer: 0.1234567, throttle: 1, brake: 0 }, undefined],
      [
        { steer: -0.5, throttle: 0.75, brake: 0.2 },
        { steer: 1, throttle: 0, brake: 1 },
      ],
      // a field another phase adds later: recorded without the codec knowing its name
      [
        { steer: -0.5, throttle: 0.75, brake: 0.2, pit: true },
        { steer: 1, throttle: 0, brake: 1, limiter: true },
      ],
      [
        { steer: 0, throttle: 0, brake: 0, pit: false },
        { steer: 1, throttle: 0, brake: 1 },
      ],
    ];
    const odd = { steer: 0, throttle: 0, brake: 0, label: 'x' } as CarInput;
    ticks.push([odd, odd]);
    const fed = ticks.map((t) => enc.encode(t));
    const dec = new InputDecoder(enc.bytes(), 2, enc.ticks);
    const back = ticks.map(() => dec.next());
    expect(dec.next()).toBeNull();
    expect(back).toEqual(fed);
    // what is fed is on the input grid, and absent keys read as off
    expect(fed[0]?.[0]?.steer).toBe(Math.round(0.1234567 * INPUT_SCALE) / INPUT_SCALE);
    expect(fed[0]?.[1]).toEqual(NO_INPUT);
    expect(fed[3]?.[1]).toEqual({ steer: 1, throttle: 0, brake: 1, pit: false, limiter: false });
    expect(fed[2]?.[0]?.pit).toBe(true);
    expect(Object.keys(fed[4]?.[0] ?? {})).not.toContain('label');
  });

  it('packs and unpacks a replay file with its header', () => {
    const rec = new ReplayRecorder({
      track: 'baku',
      options: { laps: 3, opponents: 2 },
      raceLaps: 3,
    });
    const inputs: (CarInput | undefined)[] = [{ steer: 0.3, throttle: 1, brake: 0 }];
    const cars = [new Car(0, FORMULA_SPEC)];
    rec.step(0, inputs, cars);
    rec.step(1, inputs, cars);
    const replay = rec.finish('2026-12-14T00:00:00Z', cars);
    expect(replay.header.cars).toBe(1);
    expect(replay.header.ticks).toBe(2);
    const back = unpackReplay(packReplay(replay));
    expect(back.header).toEqual(replay.header);
    expect([...back.frames]).toEqual([...replay.frames]);
    expect(() => unpackReplay(new Uint8Array([1, 2, 3, 4, 5]))).toThrow();
  });

  it('keeps plain JSON of game options, drops instances and functions', () => {
    class Rules {
      readonly kind = 'x';
    }
    expect(
      toJson({ a: 1, b: [1, 'x'], c: new Rules(), d: () => 1, e: NaN, f: { g: true }, h: null }),
    ).toEqual({ a: 1, b: [1, 'x'], f: { g: true }, h: null });
  });
});

describe('replay determinism', () => {
  // a Baku race stepped the way Game.advance does: drivers, tap, start hold, simulation, race control
  it('a replayed race ends in the recorded state, bit for bit', () => {
    const CARS = 6;
    const TICKS = Math.round(25 / SIM_DT);
    const run = (tap: InputTap): string => {
      const sim = new Simulation(bakuTrack, new WallCollider(new TrackWalls(bakuTrack).segments));
      const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
      for (const slot of startGrid(CARS))
        sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
      const drivers = sim.cars.map(
        (_, i) =>
          new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.92 + i * 0.01, line: 0 }, SIM_DT),
      );
      const control = new RaceControl(
        {
          laps: 2,
          trackLength: bakuTrack.length,
          lineAt: 0,
          dt: SIM_DT,
          lights: new StartLights(7, SIM_DT),
        },
        sim.cars,
      );
      const raw: (CarInput | undefined)[] = [];
      const fed: CarInput[] = [];
      for (let t = 0; t < TICKS; t++) {
        if (!tap.replaying) sim.cars.forEach((car, i) => (raw[i] = drivers[i]?.control(car)));
        tap.step(sim.tick, raw, sim.cars);
        const held = control.holding(sim.tick);
        sim.cars.forEach((_, i) => (fed[i] = held ? NO_INPUT : (raw[i] ?? NO_INPUT)));
        sim.step(fed);
        tap.observe?.(control.step(sim.cars, sim.tick), sim.tick);
      }
      if (tap instanceof ReplayPlayer) tap.check(sim.cars, sim.tick);
      return stateHash(sim.cars);
    };
    const recorder = new ReplayRecorder({ track: 'baku' });
    recorder.describe({ laps: 2 }, 2);
    const recorded = run(recorder);
    const replay = unpackReplay(packReplay(recorder.finish('now')));
    expect(replay.header.ticks).toBe(TICKS);
    expect(replay.header.hash).toBe(recorded);
    const player = new ReplayPlayer(replay);
    expect(run(player)).toBe(recorded);
    expect(player.verified).toBe(true);
    // the record is compact: a few bytes per car and tick
    expect(replay.frames.length / (TICKS * CARS)).toBeLessThan(4);
    // and the check is not blind: one changed input changes the end state
    const bytes = new Uint8Array(replay.frames);
    const tampered = new ReplayPlayer({ header: replay.header, frames: bytes });
    const original = tampered.step.bind(tampered);
    tampered.step = (tick, inputs, cars) => {
      original(tick, inputs, cars);
      if (tick === 1500) inputs[2] = { steer: 1, throttle: 1, brake: 0 };
    };
    expect(run(tampered)).not.toBe(recorded);
  });
});

describe('replay rewind (a jump back without reloading)', () => {
  const CARS = 5;
  const TICKS = Math.round(20 / SIM_DT);
  /** A Baku race stepped like Game.advance; `before` is told every step's tick between two steps. */
  function race(tap: InputTap) {
    const walls = new TrackWalls(bakuTrack);
    const collider = new WallCollider(walls.segments);
    const sim = new Simulation(bakuTrack, collider);
    const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
    for (const slot of startGrid(CARS))
      sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
    const drivers = sim.cars.map(
      (_, i) =>
        new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.93 + i * 0.01, line: 0 }, SIM_DT),
    );
    const control = new RaceControl(
      {
        laps: 2,
        trackLength: bakuTrack.length,
        lineAt: 0,
        dt: SIM_DT,
        lights: new StartLights(3, SIM_DT),
      },
      sim.cars,
    );
    const raw: (CarInput | undefined)[] = [];
    const fed: CarInput[] = [];
    const step = (): void => {
      if (!tap.replaying) sim.cars.forEach((car, i) => (raw[i] = drivers[i]?.control(car)));
      tap.step(sim.tick, raw, sim.cars);
      const held = control.holding(sim.tick);
      sim.cars.forEach((_, i) => (fed[i] = held ? NO_INPUT : (raw[i] ?? NO_INPUT)));
      sim.step(fed);
      tap.observe?.(control.step(sim.cars, sim.tick), sim.tick);
    };
    const state = {
      roots: [sim, control, drivers, raw, fed, tap],
      skip: new Set<object>([bakuTrack, walls, walls.segments, collider, profile]),
    };
    return { sim, control, step, state };
  }

  it('restoring a snapshot and running on gives the same end state, bit for bit', () => {
    const recorder = new ReplayRecorder({ track: 'baku' });
    const live = race(recorder);
    for (let t = 0; t < TICKS; t++) live.step();
    const recorded = stateHash(live.sim.cars);
    const replay = unpackReplay(packReplay(recorder.finish('now', live.sim.cars)));

    const player = new ReplayPlayer(replay);
    const r = race(player);
    const marks = [0, 600, 1200, 1800];
    const buffer = new RewindBuffer(() => r.state, marks);
    player.onStep = (tick) => {
      buffer.before(tick);
    };
    for (let t = 0; t < TICKS; t++) r.step();
    expect(buffer.count).toBe(marks.length);
    player.check(r.sim.cars, r.sim.tick);
    expect(player.verified).toBe(true);
    expect(stateHash(r.sim.cars)).toBe(recorded);

    // back to tick 1200 (the snapshot at or before 1500), then on to the end again: the same race
    const snap = buffer.at(1500);
    expect(snap?.tick).toBe(1200);
    snap?.restore();
    expect(r.sim.tick).toBe(1200);
    expect(player.tick).toBe(1200);
    expect(player.verified).toBeNull();
    while (r.sim.tick < TICKS) r.step();
    player.check(r.sim.cars, r.sim.tick);
    expect(stateHash(r.sim.cars)).toBe(recorded);
    expect(player.verified).toBe(true);
    expect(r.control.leaderLap).toBeGreaterThanOrEqual(1);

    // and all the way back to the first step
    buffer.at(0)?.restore();
    expect(r.sim.tick).toBe(0);
    while (r.sim.tick < TICKS) r.step();
    expect(stateHash(r.sim.cars)).toBe(recorded);
  });

  it('a snapshot puts back objects, arrays, maps and sets in place and drops later fields', () => {
    const shared = { n: 1 };
    const obj: {
      a: number;
      list: number[];
      m: Map<string, { n: number }>;
      s: Set<number>;
      late?: number;
    } = { a: 1, list: [1, 2], m: new Map([['x', shared]]), s: new Set([1]) };
    const geometry = { big: [1, 2, 3] };
    const root = { obj, geometry, typed: new Float64Array([5]) };
    const snap = StateSnapshot.take([root], new Set([geometry]), 7);
    obj.a = 2;
    obj.list.push(3);
    shared.n = 9;
    obj.m.set('y', { n: 3 });
    obj.s.add(2);
    obj.late = 4;
    geometry.big.push(4);
    snap.restore();
    expect(obj).toEqual({ a: 1, list: [1, 2], m: new Map([['x', { n: 1 }]]), s: new Set([1]) });
    expect(obj.m.get('x')).toBe(shared);
    // skipped objects are left as they are
    expect(geometry.big).toEqual([1, 2, 3, 4]);
    expect(snap.tick).toBe(7);
  });

  it('a lap jump goes to the next lap start, or back to this lap or the one before', () => {
    const laps = [1000, 2000, 3000];
    const clock = (tick: number) => ({
      tick,
      lapAt: (t: number): number => 1 + laps.filter((l) => l <= t).length,
      lapStart: (lap: number): number => (lap <= 1 ? 0 : (laps[lap - 2] ?? 4000)),
    });
    expect(lapJumpTarget(clock(1500), 4, 1)).toBe(2000);
    // well into lap 2: back to its start; just after it began: to lap 1
    expect(lapJumpTarget(clock(1500), 4, -1)).toBe(1000);
    expect(lapJumpTarget(clock(1100), 4, -1)).toBe(0);
    expect(lapJumpTarget(clock(100), 4, -1)).toBe(0);
    // on the last lap forwards stays put
    expect(lapJumpTarget(clock(3500), 4, 1)).toBe(3500);
  });
});
