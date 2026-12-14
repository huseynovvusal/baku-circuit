import { it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { PitStops } from '@/game/PitStops';
import type { PitStrategy } from '@/race/PitTypes';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { PitLane } from '@/world/PitLane';
import { TrackWalls } from '@/world/TrackWalls';
import { gameStyle } from './raceRun';

/**
 * Headless pit lane probe: computer cars race LAPS laps from a rolling start, every car stops once (even
 * ids at the end of lap 1, odd ids at the end of lap 2). Prints wall and car hits in and near the pit lane
 * and elsewhere, every stop and lane time, and the top speed between the speed lines. Run with
 *   CARS=10 LAPS=3 npx vitest run --config tools/ai/vitest.config.ts tools/ai/pits.test.ts
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};

it('pit lane probe', () => {
  const cars = env('CARS', 10);
  const laps = env('LAPS', 3);
  const minImpact = env('MIN', 3);
  const track = bakuTrack;
  const lane = new PitLane(track);
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track, lane).segments));
  // a rolling start well before the line, two by two
  for (let i = 0; i < cars; i++) {
    const c = sim.addCar(FORMULA_SPEC, 4300 - Math.floor(i / 2) * 24, (i % 2) * 4 - 2);
    const v = 0.7 * profile.at(c.lapDistance);
    c.vx = Math.cos(c.heading) * v;
    c.vy = Math.sin(c.heading) * v;
  }
  const done = new Array<number>(cars).fill(0);
  const last = sim.cars.map((c) => c.lapDistance);
  const strategy: PitStrategy = {
    wantsPit: (id, lap) => lap + 1 === (id % 2 === 0 ? 1 : 2),
    nextCompound: () => 'hard',
  };
  const pits = new PitStops({
    lane,
    track,
    profile,
    cars: sim.cars,
    dt: SIM_DT,
    race: {
      standingOf: (id) => ({ laps: Math.max(0, done[id] ?? 0) }),
      addPenalty: () => undefined,
      servePenalty: () => 0,
      retire: () => undefined,
      lapsDone: (id) => Math.max(0, done[id] ?? 0),
      raceLaps: laps,
    },
    strategy,
    human: null,
  });
  const drivers = sim.cars.map((_, i) =>
    pits.wrap(new RaceDriver(track, profile, sim.cars, gameStyle(i), SIM_DT)),
  );
  const near = (x: number, y: number): boolean => {
    const at = lane.locate(x, y);
    return (
      at.s > -60 && at.s < lane.length + 60 && Math.abs(at.lateral) < lane.halfWidthAt(at.s) + 3
    );
  };
  const lines: string[] = [];
  const counts = { laneWall: 0, trackWall: 0, laneCar: 0, trackCar: 0 };
  let topZone = 0;
  const inputs: CarInput[] = [];
  const limit = (laps * 130 + 60) / SIM_DT;
  for (let t = 0; t < limit && done.some((l) => l < laps); t++) {
    sim.cars.forEach((c, i) => {
      const d = drivers[i];
      if (d) inputs[i] = pits.input(c, d.control(c));
    });
    for (const e of sim.step(inputs)) {
      if (e.impact < minImpact) continue;
      const car = sim.cars[e.carId];
      const inLane = car ? near(car.x, car.y) : false;
      const where = car ? `lap ${car.lapDistance.toFixed(0)}` : '';
      if (e.type === 'wallHit') {
        if (inLane) counts.laneWall++;
        else counts.trackWall++;
      } else if (inLane) counts.laneCar++;
      else counts.trackCar++;
      lines.push(
        `${(sim.tick * SIM_DT).toFixed(1)}s ${e.type} car ${String(e.carId)}${e.type === 'carHit' ? `/${String(e.otherId)}` : ''} ${e.impact.toFixed(1)} m/s ${where}${inLane ? ' LANE' : ''}`,
      );
    }
    pits.afterStep(sim.cars, inputs, sim.tick, []);
    for (const e of pits.drain()) {
      if (e.type === 'pitStop')
        lines.push(
          `${(e.tick * SIM_DT).toFixed(1)}s stop car ${String(e.carId)} ${e.seconds.toFixed(1)} s`,
        );
      else if (e.type === 'pitExit')
        lines.push(
          `${(e.tick * SIM_DT).toFixed(1)}s exit car ${String(e.carId)} lane ${e.laneTime.toFixed(1)} s stopped ${String(e.stopped)}`,
        );
      else if (e.type === 'pitSpeeding')
        lines.push(
          `${(e.tick * SIM_DT).toFixed(1)}s SPEEDING car ${String(e.carId)} ${e.kmh.toFixed(1)}`,
        );
    }
    sim.cars.forEach((c, i) => {
      // a lap is done when the car passes the line (lap metre 0) going forwards
      if ((last[i] ?? 0) > track.length - 300 && c.lapDistance < 300) done[i] = (done[i] ?? 0) + 1;
      last[i] = c.lapDistance;
      const p = pits.control.positionOf(c.id);
      if (p && lane.inLimitZone(p.s)) topZone = Math.max(topZone, c.speed * 3.6);
    });
  }
  const stops = sim.cars.map((c) => pits.control.stopsOf(c.id));
  process.stdout.write(
    `\n== pit probe: ${String(cars)} cars, ${String(laps)} laps, ${(sim.tick * SIM_DT).toFixed(0)} s ==\n` +
      `${lines.join('\n')}\n` +
      `hits >= ${String(minImpact)} m/s: lane walls ${String(counts.laneWall)}, lane cars ${String(counts.laneCar)}, ` +
      `track walls ${String(counts.trackWall)}, track cars ${String(counts.trackCar)}\n` +
      `stops per car ${stops.join(',')}; laps done ${done.join(',')}; top speed between the lines ${topZone.toFixed(1)} km/h\n`,
  );
}, 600_000);
