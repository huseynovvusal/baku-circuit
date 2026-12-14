import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { PitStops } from '@/game/PitStops';
import type { Compound, PitStrategy } from '@/race/PitTypes';
import { compoundOfCode, tyreCode } from '@/race/PitTypes';
import { RaceControl } from '@/race/RaceControl';
import { packReplay, stateHash, unpackReplay } from '@/race/replay/Replay';
import { ReplayPlayer, ReplayRecorder, type InputTap } from '@/race/replay/ReplayTap';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { fitTyres } from '@/sim/Tyres';
import { NO_INPUT, type CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';

/**
 * A pit wall like the AI strategy: the set for the next stop is planned when it decides to box, so only a
 * run with the pit wall (not a replay) knows it, unless the set travels with the input.
 */
class PlanningWall implements PitStrategy {
  private readonly planned = new Map<number, Compound>();
  wantsPit(carIndex: number, lap: number): boolean {
    if (lap > 0) return false;
    this.planned.set(carIndex, 'hard');
    return true;
  }
  nextCompound(carIndex: number): Compound {
    return this.planned.get(carIndex) ?? 'soft';
  }
}

describe('tyre codes in the input', () => {
  it('round-trip every compound; no wish and unknown codes are null', () => {
    for (const c of ['soft', 'medium', 'hard'] as const)
      expect(compoundOfCode(tyreCode(c))).toBe(c);
    expect(compoundOfCode(undefined)).toBeNull();
    expect(compoundOfCode(0)).toBeNull();
    expect(compoundOfCode(4)).toBeNull();
    expect(compoundOfCode(1.5)).toBeNull();
  });
});

describe('replay with pit stops', () => {
  it('a replayed race with stops fits the same sets and ends in the recorded state', () => {
    const CARS = 3;
    const TICKS = Math.round(175 / SIM_DT);
    const lane = new PitLane(bakuTrack);
    const run = (tap: InputTap): { hash: string; sets: Compound[]; stops: number } => {
      const sim = new Simulation(
        bakuTrack,
        new WallCollider(new TrackWalls(bakuTrack, lane).segments),
      );
      const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
      for (const slot of startGrid(CARS))
        sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
      for (const car of sim.cars) fitTyres(car.tyres, 'medium');
      const race = new RaceControl(
        {
          laps: 3,
          trackLength: bakuTrack.length,
          lineAt: 0,
          dt: SIM_DT,
          lights: new StartLights(7, SIM_DT),
        },
        sim.cars,
      );
      const pits = new PitStops({
        lane,
        track: bakuTrack,
        profile,
        cars: sim.cars,
        dt: SIM_DT,
        race: {
          standingOf: (id) => race.standingOf(id),
          addPenalty: (id, s, reason) => {
            race.addPenalty(id, s, reason);
          },
          servePenalty: (id, s) => race.servePenalty(id, s),
          retire: (id) => {
            race.retire(id);
          },
          lapsDone: (id) => race.standingOf(id)?.laps ?? 0,
          raceLaps: race.laps,
        },
        strategy: new PlanningWall(),
        human: null,
      });
      const drivers = sim.cars.map((_, i) =>
        pits.wrap(
          new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.9 + i * 0.01, line: 0 }, SIM_DT),
        ),
      );
      const raw: (CarInput | undefined)[] = [];
      const fed: CarInput[] = [];
      let stops = 0;
      for (let t = 0; t < TICKS; t++) {
        if (!tap.replaying) sim.cars.forEach((car, i) => (raw[i] = drivers[i]?.control(car)));
        tap.step(sim.tick, raw, sim.cars);
        const held = race.holding(sim.tick);
        sim.cars.forEach((car, i) => {
          const input = raw[i] ?? NO_INPUT;
          fed[i] = held ? NO_INPUT : race.limit(car, pits.input(car, input));
        });
        sim.step(fed);
        const events = race.step(sim.cars, sim.tick);
        tap.observe?.(events, sim.tick);
        pits.afterStep(sim.cars, fed, sim.tick, events);
        for (const e of pits.drain()) {
          const car = sim.cars.find((c) => c.id === e.carId);
          if (e.type === 'pitStop' && e.compound && car) {
            fitTyres(car.tyres, e.compound);
            stops++;
          }
        }
      }
      if (tap instanceof ReplayPlayer) tap.check(sim.cars, sim.tick);
      return { hash: stateHash(sim.cars), sets: sim.cars.map((c) => c.tyres.compound), stops };
    };
    const recorder = new ReplayRecorder({ track: 'baku' });
    recorder.describe({ laps: 3 }, 3);
    const recorded = run(recorder);
    expect(recorded.stops).toBe(CARS);
    expect(recorded.sets).toEqual(['hard', 'hard', 'hard']);
    const replay = unpackReplay(packReplay(recorder.finish('now')));
    expect(replay.header.hash).toBe(recorded.hash);
    const player = new ReplayPlayer(replay);
    const played = run(player);
    expect(played.sets).toEqual(recorded.sets);
    expect(played.hash).toBe(recorded.hash);
    expect(player.verified).toBe(true);
  });
});
