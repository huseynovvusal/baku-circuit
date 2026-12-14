import { it } from 'vitest';
import type { ForcedIncident, Response } from '@/race/Neutralisation';
import { bakuTrack } from '@/world/baku';
import { bakuMarshalPosts, BAKU_TOWER_START, runFullRace } from './fullRace';

/**
 * The whole race flow as the game runs it (tools/ai/fullRace.ts). Run with
 *   CARS=10 LAPS=5 FORMATION=1 BOX=2 INC=sc@2600@200,red@1200@420 \
 *     npx vitest run --config tools/ai/vitest.config.ts tools/ai/fullRace.test.ts
 * INC: incidents as type@lap metre@race seconds; ROLL=1 a rolling start; BOX: laps every car boxes after
 * (left out: the tyre strategy). GAME=1 the plain game URL's race: rolling from 320 m before the Maiden Tower
 * (gameScene.ts) with the dressing's marshal posts; AT=<lap m> the grid elsewhere; MAXT=<s> stop early.
 * TRACE_CARS=<id>,<id> (with TRACE_FROM / TRACE_TO seconds) logs those cars every 0.25 s. Prints hits over
 * MIN m/s (default 2), penalties, track states, the order at each neutralisation and its restart, the result.
 */
const env = (key: string, fallback: number): number => {
  const v = Number(process.env[key]);
  return Number.isFinite(v) && process.env[key] !== undefined ? v : fallback;
};

function incidents(text: string | undefined): ForcedIncident[] {
  if (!text) return [];
  return text.split(',').map((part) => {
    const [type, at, time] = part.split('@');
    return { type: (type ?? 'sc') as Response, at: Number(at), time: Number(time) };
  });
}

it('full race probe', { timeout: 900_000 }, () => {
  const box = process.env.BOX;
  const game = process.env.GAME === '1';
  const maxTime = process.env.MAXT === undefined ? undefined : env('MAXT', 0);
  const out = runFullRace(bakuTrack, {
    cars: env('CARS', 10),
    laps: env('LAPS', 5),
    formation: process.env.FORMATION === '1',
    rolling: process.env.ROLL === '1' || game,
    startAt: env('AT', game ? BAKU_TOWER_START : 0),
    ...(game ? { posts: bakuMarshalPosts() } : {}),
    ...(maxTime !== undefined ? { maxTime } : {}),
    incidents: incidents(process.env.INC),
    ...(box ? { boxLaps: box.split(',').map(Number) } : {}),
    minImpact: env('MIN', 2),
    seed: env('SEED', 1),
  });
  process.stdout.write(
    [
      `\n== full race: ${String(env('CARS', 10))} cars, ${String(env('LAPS', 5))} laps, formation ${process.env.FORMATION ?? '0'}, roll ${process.env.ROLL ?? '0'}, incidents ${process.env.INC ?? '-'} ==`,
      `ended ${out.time.toFixed(0)} s, classified ${String(out.classified)}, grid ready ${out.gridReady?.toFixed(1) ?? '-'} s, stops ${String(out.stops)}`,
      'Log:',
      ...out.log.map((l) => `  ${l}`),
      `Hits: ${String(out.hits.length)}`,
      ...out.hits.slice(0, 40).map((l) => `  ${l}`),
      `Penalties: ${String(out.penalties.length)}`,
      ...out.penalties.map((l) => `  ${l}`),
      ...out.order.map(
        (o, i) =>
          `Neutral ${String(i + 1)}: order ${o.neutral.join(' ')} -> restart ${o.restart.join(' ')}`,
      ),
      `Result: ${out.result}`,
      '',
    ].join('\n'),
  );
});
