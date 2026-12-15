import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import type { Driver } from '@/drivers/Driver';
import { PitStops } from '@/game/PitStops';
import { RaceNeutral } from '@/game/RaceNeutral';
import { RaceControl } from '@/race/RaceControl';
import { TrackLimits } from '@/race/TrackLimits';
import type { Car } from '@/sim/Car';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';

const track = bakuTrack;
const lane = new PitLane(track);
const profile = new SpeedProfile(track, FORMULA_SPEC);
/** where the pit lane leaves the track, lap metres */
const ENTRY = lane.lapAt[0] ?? 0;

/**
 * The red flag with the person's car wired as src/game/Game.ts wires it: the person's driver (a race driver
 * stands in for the keys) inside the red-flag driver, no pit wall, the pit rules' assists on its input.
 */
describe('the person in the red-flag queue', () => {
  it(
    'stands in the queue while a car past the lane entry comes round, and the game knows it waits',
    {
      timeout: 60_000,
    },
    () => {
      const sim = new Simulation(track, new WallCollider(new TrackWalls(track, lane).segments));
      // the person 400 m before the lane entry, a car 60 m past it (it has to come round once more)
      sim.addCar(FORMULA_SPEC, ENTRY - 400, 0);
      sim.addCar(FORMULA_SPEC, track.wrap(ENTRY + 60), 0);
      for (const car of sim.cars) {
        const v = 0.5 * profile.at(car.lapDistance);
        car.vx = Math.cos(car.heading) * v;
        car.vy = Math.sin(car.heading) * v;
      }
      const aware: Car[] = [...sim.cars];
      let pits: PitStops | null = null;
      const race = new RaceControl(
        {
          laps: 6,
          trackLength: track.length,
          lineAt: 0,
          dt: SIM_DT,
          lights: null,
          limits: TrackLimits.forTrack(track),
          neutral: {
            track,
            lane,
            pace: (d) => profile.at(d),
            pitPosition: (id) => pits?.control.positionOf(id) ?? null,
            forced: { at: 2600, time: 0.5, type: 'red' },
          },
        },
        sim.cars,
        0,
      );
      const person = 0;
      pits = new PitStops({
        lane,
        track,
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
        strategy: null,
        human: person,
        buttons: { pit: false, limiter: false },
      });
      const p = pits;
      const racers = sim.cars.map(
        () => new RaceDriver(track, profile, aware, { pace: 1, line: 0 }, SIM_DT),
      );
      const neutral = new RaceNeutral({
        race,
        track,
        cars: sim.cars,
        aware,
        pits: p,
        lane,
        dt: SIM_DT,
        human: person,
        profile,
      });
      for (const d of racers) d.rules = neutral.rules;
      const drivers: Driver[] = racers.map((d, i) => neutral.wrap(i === person ? d : p.wrap(d)));
      const inputs: CarInput[] = [];
      const me = sim.cars[person];
      if (!me) throw new Error('no car');
      let waited = 0;
      let waitedOnTheWay = 0;
      let waitedAtGreen = 0;
      let suspended = false;
      while (sim.time < 300) {
        sim.cars.forEach((car, i) => {
          const raw = drivers[i]?.control(car);
          if (raw) inputs[i] = race.limit(car, p.input(car, raw));
        });
        const simEvents = sim.step(inputs);
        const events = race.step(sim.cars, sim.tick, simEvents);
        neutral.afterStep(events);
        p.afterStep(sim.cars, inputs, sim.tick, events);
        p.drain();
        const state = race.flags?.state ?? 'green';
        if (state === 'suspended') suspended = true;
        const waiting = neutral.waitingInLane(me);
        if (waiting) waited += SIM_DT;
        if (waiting && p.control.positionOf(person) === null) waitedOnTheWay += SIM_DT;
        if (waiting && race.flags?.holdAt === null) waitedAtGreen += SIM_DT;
        if (suspended && race.flags?.holdAt === null) break;
      }
      // the other car's extra lap at the red-flag pace: the person stood in the queue for minutes
      expect(suspended).toBe(true);
      expect(waited).toBeGreaterThan(120);
      // never while it is still driving to the lane, nor once the queue may leave
      expect(waitedOnTheWay).toBe(0);
      expect(waitedAtGreen).toBe(0);
    },
  );
});
