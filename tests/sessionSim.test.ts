import { describe, expect, it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { SessionRules } from '@/game/SessionRules';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { NO_INPUT, type CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuPitLane, bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';

const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);

/** A short qualifying at Baku with computer cars, stepped like the Game does; `batch` steps per "frame". */
function qualifying(cars: number, batch: number): { grid: readonly number[] | null; log: string } {
  const pit = bakuPitLane;
  if (!pit) throw new Error('Baku has a pit lane');
  const sim = new Simulation(
    bakuTrack,
    new WallCollider(new TrackWalls(bakuTrack, new PitLane(bakuTrack)).segments),
  );
  for (let i = 0; i < cars; i++) sim.addCar(FORMULA_SPEC, i * 30, 0);
  const drivers = sim.cars.map(
    (_, i) =>
      new RaceDriver(bakuTrack, profile, sim.cars, { pace: 0.92 + i * 0.02, line: 0 }, SIM_DT),
  );
  const rules = new SessionRules({
    kind: 'qualifying',
    format: 'short',
    track: bakuTrack,
    pit,
    profile,
    dt: SIM_DT,
    humans: [],
    playerId: 0,
    scale: 0.3,
  });
  const session = rules.bind(sim.cars, sim.tick);
  const log: string[] = [];
  const inputs: CarInput[] = [];
  let guard = 0;
  while (session.phase !== 'over' && guard++ < 400000 / batch) {
    for (let s = 0; s < batch; s++) {
      sim.cars.forEach((car, i) => {
        inputs[i] = rules.input(car, sim.tick, () => drivers[i]?.control(car)) ?? NO_INPUT;
      });
      sim.step(inputs);
      rules.afterStep(sim.cars, sim.tick, []);
    }
    for (const e of rules.drain())
      if (e.type === 'lap') log.push(`${String(e.carId)}:${e.time.toFixed(4)}`);
  }
  return { grid: session.results, log: log.join(' ') };
}

describe('qualifying on the real track', () => {
  it('gets every car a lap, parks them, and grids the fastest first', () => {
    const { grid, log } = qualifying(3, 1);
    expect(grid).not.toBeNull();
    expect(grid?.length).toBe(3);
    // the faster style (higher pace) qualifies ahead
    expect(grid).toEqual([2, 1, 0]);
    expect(log.split(' ').length).toBeGreaterThanOrEqual(3);
  }, 60000);

  it('gives the same session however the steps are batched (time skip)', () => {
    const a = qualifying(3, 1);
    const b = qualifying(3, 997);
    expect(b.grid).toEqual(a.grid);
    expect(b.log).toBe(a.log);
  }, 60000);
});
