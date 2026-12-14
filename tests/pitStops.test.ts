import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import type { Driver } from '@/drivers/Driver';
import { PitStops } from '@/game/PitStops';
import type { PitEvent } from '@/race/PitControl';
import { fixedStops, type PitStrategy } from '@/race/PitTypes';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput, SimEvent } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { BOX_LINE, PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';

const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
const lane = new PitLane(bakuTrack);

interface Run {
  events: PitEvent[];
  walls: SimEvent[];
  boxPos: { s: number; lateral: number }[];
  maxLaneKmh: number;
}

/** Cars from lap metre `from`, computer drivers with a pit wall, stepped for `seconds`. */
function run(cars: number, from: number, seconds: number, strategy: PitStrategy): Run {
  const sim = new Simulation(bakuTrack, new WallCollider(new TrackWalls(bakuTrack, lane).segments));
  for (let i = 0; i < cars; i++) sim.addCar(FORMULA_SPEC, from - i * 40, (i % 2) * 2 - 1);
  for (const c of sim.cars) {
    const v = 0.8 * profile.at(c.lapDistance);
    c.vx = Math.cos(c.heading) * v;
    c.vy = Math.sin(c.heading) * v;
  }
  let laps = 0;
  const pits = new PitStops({
    lane,
    track: bakuTrack,
    profile,
    cars: sim.cars,
    dt: SIM_DT,
    race: {
      standingOf: () => ({ laps }),
      addPenalty: () => undefined,
      servePenalty: () => 0,
      retire: () => undefined,
      lapsDone: () => laps,
      raceLaps: 10,
    },
    strategy,
    human: null,
  });
  const drivers: Driver[] = sim.cars.map((_, i) =>
    pits.wrap(
      new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.95 + i * 0.01, line: 0 }, SIM_DT),
    ),
  );
  const out: Run = { events: [], walls: [], boxPos: [], maxLaneKmh: 0 };
  const inputs: CarInput[] = [];
  for (let t = 0; t < seconds / SIM_DT; t++) {
    sim.cars.forEach((c, i) => {
      const d = drivers[i];
      if (d) inputs[i] = pits.input(c, d.control(c));
    });
    for (const e of sim.step(inputs)) if (e.type === 'wallHit') out.walls.push(e);
    pits.afterStep(sim.cars, inputs, sim.tick, []);
    for (const e of pits.drain()) {
      out.events.push(e);
      if (e.type === 'pitStop') {
        const c = sim.cars[e.carId];
        if (c) out.boxPos.push(lane.locate(c.x, c.y));
      }
      if (e.type === 'pitExit') laps++;
    }
    for (const c of sim.cars) {
      const p = pits.control.positionOf(c.id);
      if (p && lane.inLimitZone(p.s)) out.maxLaneKmh = Math.max(out.maxLaneKmh, c.speed * 3.6);
    }
  }
  return out;
}

describe('pit stops on the Baku pit lane', () => {
  it('a computer car boxes when its strategy says, stops in its box for 2.4 s and rejoins', () => {
    const r = run(1, 4400, 75, fixedStops([1]));
    const types = r.events.map((e) => e.type);
    expect(types).toEqual(['pitEntry', 'pitStop', 'pitRelease', 'pitExit']);
    const box = lane.boxOf(0);
    const at = r.boxPos[0];
    expect(at).toBeDefined();
    if (at) {
      expect(Math.abs(at.s - box.s)).toBeLessThan(1);
      expect(Math.abs(at.lateral - BOX_LINE)).toBeLessThan(0.6);
    }
    const stop = r.events.find((e) => e.type === 'pitStop');
    const release = r.events.find((e) => e.type === 'pitRelease');
    expect(release && stop ? (release.tick - stop.tick) * SIM_DT : 0).toBeCloseTo(2.4, 1);
    expect(r.maxLaneKmh).toBeLessThan(81);
    expect(r.walls.filter((w) => w.impact > 3)).toEqual([]);
    const exit = r.events.find((e) => e.type === 'pitExit');
    console.log('lane time', exit?.type === 'pitExit' ? exit.laneTime.toFixed(1) : '-');
  });

  it('without a call the car stays on the track', () => {
    const r = run(1, 4400, 40, fixedStops([5]));
    expect(r.events).toEqual([]);
  });
});
