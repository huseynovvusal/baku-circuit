import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import { it } from 'vitest';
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

/**
 * Time-skip speed probe: a qualifying segment at Baku with computer cars, stepped as the Game does, timed
 * per part (drivers, simulation, session rules). Run with
 *   CARS=20 npx vitest run --config tools/ai/vitest.config.ts tools/ai/skipSpeed.test.ts
 */
it('skip speed probe', async () => {
  const prof = process.env.PROF ? new Session() : null;
  if (prof) {
    prof.connect();
    await new Promise((r) => prof.post('Profiler.enable', () => prof.post('Profiler.start', r)));
  }
  const n = Number(process.env.CARS ?? 20);
  const pit = bakuPitLane;
  if (!pit) throw new Error('Baku has a pit lane');
  const profile = new SpeedProfile(bakuTrack, FORMULA_SPEC);
  const sim = new Simulation(
    bakuTrack,
    new WallCollider(new TrackWalls(bakuTrack, new PitLane(bakuTrack)).segments),
  );
  for (let i = 0; i < n; i++) sim.addCar(FORMULA_SPEC, i * 30, 0);
  const drivers = sim.cars.map(
    (_, i) =>
      new RaceDriver(
        bakuTrack,
        profile,
        sim.cars,
        { pace: 0.92 + (i % 10) * 0.009, line: 0 },
        SIM_DT,
      ),
  );
  const rules = new SessionRules({
    kind: 'qualifying',
    format: 'knockout',
    track: bakuTrack,
    pit,
    profile,
    dt: SIM_DT,
    humans: [],
    playerId: 0,
    scale: Number(process.env.SCALE ?? 1),
  });
  const session = rules.bind(sim.cars, sim.tick);
  const inputs: CarInput[] = [];
  const t = { drive: 0, sim: 0, rules: 0 };
  const t0 = performance.now();
  const steps = Number(process.env.STEPS ?? 120 * 120);
  for (let s = 0; s < steps && session.phase !== 'over'; s++) {
    const a = performance.now();
    sim.cars.forEach((car, i) => {
      inputs[i] = rules.input(car, sim.tick, () => drivers[i]?.control(car)) ?? NO_INPUT;
    });
    const b = performance.now();
    sim.step(inputs);
    const c = performance.now();
    rules.afterStep(sim.cars, sim.tick, []);
    t.rules += performance.now() - c;
    t.drive += b - a;
    t.sim += c - b;
  }
  const all = performance.now() - t0;
  if (prof && process.env.PROF)
    await new Promise<void>((r) =>
      prof.post('Profiler.stop', (_e, res) => {
        writeFileSync(process.env.PROF ?? '', JSON.stringify(res.profile));
        r();
      }),
    );
  const segTicks = session.endTick;
  process.stdout.write(
    `\n== skip speed, ${String(n)} cars, ${String(steps)} steps (${(steps * SIM_DT).toFixed(0)} s sim) ==\n` +
      `wall ${all.toFixed(0)} ms: ${((steps / all) * 1000).toFixed(0)} steps/s; drivers ${t.drive.toFixed(0)}, sim ${t.sim.toFixed(0)}, rules ${t.rules.toFixed(0)} ms\n` +
      `segment ends at tick ${String(segTicks)} (${(segTicks * SIM_DT).toFixed(0)} s)\n` +
      `state ${sim.cars
        .map((c) => `${String(c.x)},${String(c.y)},${String(c.vx)}`)
        .join(';')
        .length.toString()} ${fingerprint(sim.cars.map((c) => `${String(c.x)},${String(c.y)},${String(c.vx)}`).join(';'))}\n`,
  );
}, 600_000);

/** A short hash of a string (FNV-1a), to compare runs bit for bit. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}
