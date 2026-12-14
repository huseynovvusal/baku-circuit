import { it } from 'vitest';
import type { Compound } from '@/sim/Tyres';
import { bakuTrack } from '@/world/baku';
import { describeRace, runRace } from './raceRun';
import { runStint } from './tyreRun';

/**
 * Tyre stint probe: one car at full pace on each compound, lap times, wear and temperatures per lap. Run with
 *   LAPS=30 npx vitest run --config tools/ai/vitest.config.ts tools/ai/tyres.test.ts
 * COMPOUNDS=soft,hard limits the compounds, WEAR=2 scales the wear, EVERY=5 prints every 5th lap.
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};

it.runIf(process.env.RACE !== '1')(
  'tyre stints',
  () => {
    const laps = env('LAPS', 30);
    const every = env('EVERY', 1);
    const compounds = (process.env.COMPOUNDS ?? 'soft,medium,hard').split(',') as Compound[];
    const wearScale = env('WEAR', 1);
    for (const c of compounds) {
      const stint = runStint(bakuTrack, c, laps, 300, {
        enabled: true,
        wearScale,
        trackTemp: 38,
      });
      const lines = stint
        .map((l, i) =>
          i === 0 || (i + 1) % every === 0 || i === stint.length - 1
            ? `${String(i + 1).padStart(3)} ${l.time.toFixed(2)} wear ${(l.wear * 100).toFixed(0).padStart(3)}% ` +
              `temp ${l.temp.toFixed(0)} (${l.tempMin.toFixed(0)}-${l.tempMax.toFixed(0)}) grip ${l.grip.toFixed(3)}` +
              (l.hits > 0 ? ` hits ${String(l.hits)}` : '') +
              (process.env.CORNERS
                ? ` | wear ${l.wears.map((w) => (w * 100).toFixed(0)).join('/')} temp ${l.temps.map((t) => t.toFixed(0)).join('/')}`
                : '')
            : '',
        )
        .filter((s) => s !== '');
      process.stdout.write(`\n== ${c} x${String(wearScale)} ==\n${lines.join('\n')}\n`);
    }
  },
  900_000,
);

/**
 * The race probe with tyres on and off: RACE=1 CARS=10 LAPS=5 WEAR=1. Prints hits and lap times of both.
 */
it.runIf(process.env.RACE === '1')(
  'race with tyres',
  () => {
    const cars = env('CARS', 10);
    const laps = env('LAPS', 5);
    const wearScale = env('WEAR', 1);
    const compounds = Array.from({ length: cars }, (_, i): Compound =>
      i % 3 === 0 ? 'soft' : i % 3 === 1 ? 'medium' : 'hard',
    );
    for (const on of [false, true]) {
      const r = runRace(bakuTrack, {
        cars,
        laps,
        startAt: 300,
        ...(on
          ? { tyres: { settings: { enabled: true, wearScale, trackTemp: 38 }, compounds } }
          : {}),
      });
      process.stdout.write(`\n== tyres ${on ? 'on' : 'off'} ==\n${describeRace(r, [])}\n`);
    }
  },
  900_000,
);
