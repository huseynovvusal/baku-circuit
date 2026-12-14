import { it } from 'vitest';
import { bakuTrack } from '@/world/baku';
import { runRace } from './raceRun';
const dump = (cars: number, at: number, tick: number) => {
  runRace(bakuTrack, { cars, laps: 9, startAt: at, maxTime: tick / 120 + 0.01, onStep: (sim) => {
    if (Math.round(sim.time * 120) !== tick) return;
    for (const c of sim.cars) process.stdout.write(`${cars}@${at} car ${c.id} d=${c.lapDistance.toFixed(0)} off=${c.trackOffset.toFixed(2)} half=${(bakuTrack.widthAt(c.lapDistance) / 2).toFixed(2)} v=${c.speed.toFixed(1)} x=${c.x.toFixed(0)} y=${c.y.toFixed(0)}\n`);
  } });
};
it('x', () => { dump(10, 2600, 480); dump(20, 0, 4800); }, 60000);
