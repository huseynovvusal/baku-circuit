import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { describeRace, runRace, soloLaps } from './raceRun';

/**
 * Headless race probe. Run with
 *   CARS=10 LAPS=3 AT=300 npx vitest run --config tools/ai/vitest.config.ts
 * Prints every hit over 3 m/s, lap times per car, the final order, passes and the solo autopilot lap.
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};

it('race probe', () => {
  const cars = env('CARS', 10);
  const laps = env('LAPS', 3);
  const at = env('AT', 300);
  const result = runRace(bakuTrack, {
    cars,
    laps,
    startAt: at,
    minImpact: env('MIN', 3),
    fixedWalls: process.env.WALLFIX === '1',
  });
  const solo = soloLaps(bakuTrack, at, 2);
  process.stdout.write(
    `\n== ${cars} cars, ${laps} laps from ${at} m ==\n${describeRace(result, solo)}\n`,
  );
  if (process.env.TWICE) {
    const again = runRace(bakuTrack, {
      cars,
      laps,
      startAt: at,
      fixedWalls: process.env.WALLFIX === '1',
    });
    const same = again.state.every((v, i) => v === result.state[i]);
    process.stdout.write(`deterministic: ${same}\n`);
  }
}, 600_000);
