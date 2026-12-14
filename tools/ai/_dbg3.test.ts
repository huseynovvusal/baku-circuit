import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { runRace } from './raceRun';
it('off', () => {
  const seen = new Set<number>();
  runRace(bakuTrack, {
    cars: Number(process.env.CARS ?? 10),
    laps: 3,
    startAt: Number(process.env.AT ?? 300),
    maxTime: Number(process.env.T1 ?? 200),
    onStep: (sim) => {
      for (const c of sim.cars)
        if (
          !seen.has(c.id) &&
          Math.abs(c.trackOffset) > bakuTrack.widthAt(c.lapDistance) / 2 + 0.3
        ) {
          seen.add(c.id);
          process.stdout.write(
            `OFF car ${c.id} t=${sim.time.toFixed(2)} d=${c.lapDistance.toFixed(0)} off=${c.trackOffset.toFixed(2)} v=${c.speed.toFixed(1)}\n`,
          );
        }
    },
  });
}, 600000);
