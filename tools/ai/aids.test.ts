import { it } from 'vitest';
import { RaceDriver } from '@/ai/RaceDriver';
import { SpeedProfile } from '@/ai/SpeedProfile';
import { FORMULA_SPEC } from '@/sim/CarSpec';
import { AIDS_OFF, aidsFor, type AidSettings } from '@/sim/DriverAids';
import { SIM_DT, Simulation } from '@/sim/Simulation';
import { WallCollider } from '@/sim/WallCollider';
import { bakuTrack } from '@/world/baku';
import { overtakeLines } from '@/world/overtakeLines';
import { TrackWalls } from '@/world/TrackWalls';
import { describeRace, runRace } from './raceRun';

/**
 * 2026 driver aids probe. Run with
 *   npx vitest run --config tools/ai/vitest.config.ts tools/ai/aids.test.ts
 * Prints the Straight Mode zones and Overtake lines, a lone full-pace car's laps with the aids off and on (lap
 * time, top speed on the seafront straight, battery), and with RACE=1 a 10-car race with and without them.
 */
const track = bakuTrack;
const f = (v: number, p = 1): string => v.toFixed(p);

function soloRun(aids: AidSettings, laps: number): string {
  const sim = new Simulation(
    track,
    new WallCollider(new TrackWalls(track).segments),
    undefined,
    aids,
  );
  const car = sim.addCar(FORMULA_SPEC, 300);
  const driver = new RaceDriver(
    track,
    new SpeedProfile(track, FORMULA_SPEC),
    sim.cars,
    { pace: 1, line: 0 },
    SIM_DT,
  );
  const out: string[] = [];
  let progress = 0;
  let last = car.lapDistance;
  let start = 0;
  let lap = 0;
  let top = 0;
  let minSoc = Infinity;
  let deployed = 0;
  let harvested = 0;
  let open = 0;
  const marks = [600, 1400, 2400, 3600, 4060, 4650, 5900];
  let soc: string[] = [];
  while (lap < laps && sim.time < laps * 200) {
    sim.step([driver.control(car)]);
    let step = car.lapDistance - last;
    if (step < -track.length / 2) step += track.length;
    for (const m of marks)
      if (last < m && car.lapDistance >= m) soc.push(`${m}:${f(car.aids.energy.soc / 1e6, 2)}`);
    last = car.lapDistance;
    progress += step;
    const d = car.lapDistance;
    if (d > 4620 || d < 232) top = Math.max(top, car.speed);
    minSoc = Math.min(minSoc, car.aids.energy.soc);
    deployed += car.aids.energy.deployed * SIM_DT;
    harvested += car.aids.energy.harvested * SIM_DT;
    if (car.aids.flaps.flap > 0.5) open += car.forwardSpeed * SIM_DT;
    if (progress >= (lap + 1) * track.length) {
      out.push(
        `lap ${lap + 1}: ${f(sim.time - start, 2)} s, seafront top ${f(top * 3.6, 1)} km/h, min soc ${f(minSoc / 1e6, 2)} MJ, deployed ${f(deployed / 1e6, 2)} MJ, harvested ${f(harvested / 1e6, 2)} MJ, flaps open ${f(open, 0)} m; soc ${soc.join(' ')}`,
      );
      start = sim.time;
      lap++;
      top = 0;
      minSoc = Infinity;
      deployed = 0;
      harvested = 0;
      open = 0;
      soc = [];
    }
  }
  return out.join('\n');
}

it('aids probe', () => {
  const aids = aidsFor(track, overtakeLines(track));
  const lines: string[] = [
    `zones ${aids.zones.map((z) => `${f(z.from, 0)}-${f(z.to, 0)}`).join(', ')}; detection ${f(aids.lines.detection, 0)} activation ${f(aids.lines.activation, 0)}`,
    '-- solo, aids off --',
    soloRun(AIDS_OFF, 3),
    '-- solo, aids on --',
    soloRun(aids, 3),
  ];
  if (process.env.RACE) {
    const laps = Number(process.env.LAPS ?? 3);
    for (const mode of ['off', 'on', 'no overtake'] as const) {
      const on = mode !== 'off';
      let grants = 0;
      let used = 0;
      const was = new Map<number, string>();
      const r = runRace(track, {
        cars: 10,
        laps,
        startAt: 300,
        ...(on ? { aids: aidsFor(track, overtakeLines(track), mode === 'on') } : {}),
        onStep: (sim, inputs) => {
          for (const c of sim.cars) {
            const phase = c.aids.overtake.phase;
            if (phase === 'ready' && was.get(c.id) !== 'ready') grants++;
            was.set(c.id, phase);
            if (c.aids.overtake.active) used += SIM_DT;
          }
          void inputs;
        },
      });
      lines.push(
        `-- race, aids ${mode} --`,
        describeRace(r, [0, 0]),
        `overtake grants ${grants}, used ${f(used, 1)} s (all cars)`,
      );
    }
  }
  process.stdout.write(`\n${lines.join('\n')}\n`);
}, 600_000);
