import { it } from 'vitest';
import { FormationDriver } from '@/ai/FormationDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FORMATION_SPEED, RaceControl, type RaceEvent } from '@/race/RaceControl';
import { slotCentre, startGrid } from '@/race/StartGrid';
import { StartLights } from '@/race/StartLights';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import type { CarInput } from '@/sim/types';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { TrackWalls } from '@/world/TrackWalls';

/**
 * Headless formation-lap probe: the whole field does the formation lap from the real grid as in the game
 * (?formation=1), every car driven by FormationDriver. Prints wall and car hits over 1 m/s, the lap's
 * length in time, and how far from its box centre each car stopped. Run with
 *   CARS=20 npx vitest run --config tools/ai/vitest.config.ts tools/ai/formation.test.ts
 */
it('formation probe', () => {
  const n = Number(process.env.CARS ?? 20);
  const track = bakuTrack;
  const sim = new Simulation(track, new WallCollider(new TrackWalls(track).segments));
  const profile = new SpeedProfile(track, FORMULA_SPEC);
  const grid = startGrid(n);
  for (const slot of grid)
    sim.addCar(FORMULA_SPEC, slotCentre(slot, FORMULA_SPEC.length), slot.offset);
  const race = new RaceControl(
    {
      laps: 3,
      trackLength: track.length,
      lineAt: 0,
      dt: SIM_DT,
      lights: new StartLights(1, SIM_DT),
      formation: true,
    },
    sim.cars,
  );
  const drivers = sim.cars.map(
    (car, i) =>
      new FormationDriver(
        track,
        profile,
        sim.cars[i - 1] ?? null,
        { offset: grid[i]?.offset ?? 0, remaining: (c) => race.formationRemaining(c.id) },
        FORMATION_SPEED,
        car.spec,
        sim.cars,
      ),
  );
  const inputs: CarInput[] = [];
  const events: RaceEvent[] = [];
  const hits: string[] = [];
  let top = 0;
  const parkedAt: number[] = [];
  while (race.forming && sim.time < 400) {
    const held = race.holding(sim.tick);
    sim.cars.forEach((car, i) => {
      const input = drivers[i]?.control(car) ?? { steer: 0, throttle: 0, brake: 0 };
      inputs[i] = held ? { steer: 0, throttle: 0, brake: 0 } : race.limit(car, input);
    });
    for (const e of sim.step(inputs))
      if (e.impact > 1)
        hits.push(
          `${e.type} car ${String(e.carId)} at ${sim.cars[e.carId]?.lapDistance.toFixed(0) ?? '?'} m, ${e.impact.toFixed(1)} m/s, t=${sim.time.toFixed(1)}`,
        );
    events.push(...race.step(sim.cars, sim.tick));
    if (process.env.GAPS && sim.tick % 1200 === 0) {
      const rem = sim.cars.map((c) => race.formationRemaining(c.id) ?? 0);
      process.stdout.write(
        `t=${sim.time.toFixed(0)} gaps ${rem
          .slice(1)
          .map((r, i) => (r - (rem[i] ?? 0)).toFixed(0))
          .join(' ')} v ${sim.cars.map((c) => c.speed.toFixed(0)).join(' ')}\n`,
      );
    }
    if (process.env.RATIO && sim.tick % 120 === 0) {
      const c = sim.cars[0];
      if (c)
        process.stdout.write(
          `r ${sim.time.toFixed(0)} ${c.lapDistance.toFixed(0)} ${c.speed.toFixed(1)} ${profile.at(c.lapDistance).toFixed(1)} ${JSON.stringify(inputs[0])}\n`,
        );
    }
    if (process.env.DEBUG && sim.tick % 600 === 0) {
      const c = sim.cars[Number(process.env.DEBUG)];
      if (c)
        process.stdout.write(
          `t=${sim.time.toFixed(0)} rem=${String(race.formationRemaining(c.id)?.toFixed(2))} v=${c.speed.toFixed(2)} in=${JSON.stringify(inputs[n - 1])}\n`,
        );
    }
    for (const c of sim.cars) {
      top = Math.max(top, c.speed);
      if (race.parked(c.id) && parkedAt[c.id] === undefined) parkedAt[c.id] = sim.time;
    }
  }
  const ready = events.find((e) => e.type === 'gridReady');
  const off = sim.cars.map((c) => {
    let d = track.wrap(
      c.lapDistance - (slotCentre(grid[c.id] ?? { back: 0, offset: 0 }, 5.6) + track.length),
    );
    if (d > track.length / 2) d -= track.length;
    return `${String(c.id)}:${d.toFixed(2)}/${(c.trackOffset - (grid[c.id]?.offset ?? 0)).toFixed(2)}`;
  });
  process.stdout.write(
    `\n== formation, ${String(n)} cars ==\nready at ${ready ? (ready.tick * SIM_DT).toFixed(1) : 'never'} s, top ${(top * 3.6).toFixed(0)} km/h\n` +
      `parked: ${String(sim.cars.filter((c) => race.parked(c.id)).length)} at ${parkedAt.map((t) => t.toFixed(0)).join(' ')} s\n` +
      `box error along/across (m): ${off.join(' ')}\n` +
      `hits (${String(hits.length)}):\n${hits.slice(0, 40).join('\n')}\n`,
  );
}, 600_000);
